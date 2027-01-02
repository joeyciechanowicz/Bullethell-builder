import type { ComponentChildren } from 'preact';
import { type IconName, ICONS } from '../icons.ts';

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

interface AmountProps {
  icon: IconName;
  value: string | number;
  /** What it counts, for screen readers. */
  label: string;
  /** To show in place of the value, such as one that counts up. */
  children?: ComponentChildren;
  class?: string;
  testid?: string;
}

/** A number with a picture of what it counts. */
export function Amount({ icon, value, label, children, class: look = '', testid }: AmountProps) {
  const text = typeof value === 'number' ? value.toLocaleString('en') : value;
  return (
    <span class={`amount ${look}`} role="img" aria-label={`${text} ${label}`}>
      <Icon name={icon} />
      <span data-testid={testid}>{children ?? text}</span>
    </span>
  );
}

type Plain = Pick<AmountProps, 'class' | 'testid' | 'children'> & { value: number };
export const Scrap = (props: Plain) => <Amount icon="scrap" label="scrap" {...props} />;
export const Cores = (props: Plain) => <Amount icon="core" label={props.value === 1 ? 'core' : 'cores'} {...props} />;
export const Modules = (props: Plain) => <Amount icon="module" label={props.value === 1 ? 'module' : 'modules'} {...props} />;

/** How many of a few, without a number. */
export function Pips({ full, of }: { full: number; of: number }) {
  return (
    <span class="pips" role="img" aria-label={`${full} of ${of}`}>
      {'◆'.repeat(full)}
      {'◇'.repeat(of - full)}
    </span>
  );
}
