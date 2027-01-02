#!/usr/bin/env bash
# Puts the newest build of every open pull request in <site>/pr/<number>, and prints which:
# [{"number":30,"sha":"..."}]
# Usage: GITHUB_REPOSITORY=owner/name previews.sh <site>
set -euo pipefail

site=$1
repo="repos/$GITHUB_REPOSITORY"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Only branches of this repository: a preview shares the game's address, and so its saves.
gh api "$repo/pulls?state=open&per_page=100" \
  --jq '.[] | select(.head.repo.id == .base.repo.id) | [.number, .head.ref] | @tsv' > "$work/pulls"

while IFS=$'\t' read -r number branch; do
  # Anyone's fork can leave a file with any name, so what counts is where it was built.
  build=$(gh api "$repo/actions/artifacts?name=preview-$number&per_page=100" | jq -r --arg branch "$branch" '
    [.artifacts[] | select(.expired | not) | select(.workflow_run | .head_repository_id == .repository_id and .head_branch == $branch)]
    | max_by(.created_at) | select(. != null) | [.id, .workflow_run.head_sha] | @tsv')
  [ -n "$build" ] || continue
  IFS=$'\t' read -r id sha <<< "$build"
  # One broken preview shouldn't keep the game from going out.
  if gh api "$repo/actions/artifacts/$id/zip" > "$work/$number.zip" && unzip -q "$work/$number.zip" -d "$work/$number"; then
    mkdir -p "$site/pr"
    mv "$work/$number" "$site/pr/$number"
    jq -cn --argjson number "$number" --arg sha "$sha" '{number: $number, sha: $sha}' >> "$work/list"
  else
    echo "::warning::No preview for #$number" >&2
  fi
done < "$work/pulls"

touch "$work/list"
jq -cs . "$work/list"
