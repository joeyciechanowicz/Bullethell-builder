import type { IconName } from './icons.ts';
import type { Ailment } from './sim/content/ailments.ts';

/** How each ailment is told apart, on the ground before it hits and on you afterwards. */
export const AILMENT_LOOKS: Readonly<Record<Ailment, { icon: IconName; color: number }>> = {
  stun: { icon: 'stun', color: 0xffe45c },
  strip: { icon: 'strip', color: 0xa4ee68 },
  dizzy: { icon: 'dizzy', color: 0xff8ad8 },
  burn: { icon: 'burn', color: 0xffa04d },
  slow: { icon: 'ice', color: 0x9fdcff },
  jam: { icon: 'jam', color: 0xd8d2e6 },
  blind: { icon: 'dark', color: 0xb9a8ff },
};
