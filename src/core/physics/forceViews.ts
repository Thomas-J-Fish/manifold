/* What the views of the moments, pressure and orbits mode can be set to. */

import { LIQUIDS, SOLIDS } from './fluids';
import type { ViewSpec } from './views';

export type ForceView = 'beam' | 'lever' | 'gears' | 'tank' | 'float' | 'orbit';

const liquids = LIQUIDS.map((l) => ({ value: l.id, label: l.name }));
const FORCE = { unit: 'N', min: 0, max: 10, step: 0.1 };
const PLACE = { unit: 'cm', min: 0, max: 50, step: 1 };

export const FORCE_VIEWS: ViewSpec<ForceView>[] = [
  {
    view: 'beam',
    name: 'Balancing a beam',
    blurb: 'A metre rule on a pivot with weights hung from it. Press play to let go of it.',
    values: [
      { key: 'left', label: 'Weight on the left', default: 4, ...FORCE },
      { key: 'leftAt', label: 'Its distance from the pivot', default: 30, ...PLACE },
      { key: 'right', label: 'Weight on the right', default: 3, ...FORCE },
      { key: 'rightAt', label: 'And its distance', default: 40, ...PLACE },
      { key: 'second', label: 'Second weight on the right', default: 0, ...FORCE },
      { key: 'secondAt', label: 'And its distance', default: 20, ...PLACE },
      { key: 'beam', label: 'Weight of the beam', default: 0, unit: 'N', min: 0, max: 10, step: 0.1 },
      { key: 'middle', label: 'Middle of the beam from the pivot', default: 0, unit: 'cm', min: -30, max: 30, step: 1 },
    ],
    choices: [],
  },
  {
    view: 'lever',
    name: 'Levers',
    blurb: 'A small force a long way from the pivot does the work of a big one close to it.',
    values: [
      { key: 'load', label: 'Load', unit: 'N', default: 600, min: 1, max: 1000, step: 1, log: true },
      { key: 'loadAt', label: 'Load to pivot', unit: 'cm', default: 20, min: 5, max: 80, step: 1 },
      { key: 'effortAt', label: 'Effort to pivot', unit: 'cm', default: 120, min: 10, max: 160, step: 1 },
    ],
    choices: [
      {
        key: 'kind',
        label: 'Lever',
        default: 'crowbar',
        options: [
          { value: 'crowbar', label: 'Crowbar' },
          { value: 'barrow', label: 'Wheelbarrow' },
          { value: 'rod', label: 'Fishing rod' },
        ],
      },
    ],
  },
  {
    view: 'gears',
    name: 'Gears',
    blurb: 'Where two gears touch, their teeth push equally hard and go equally fast. Everything else follows from their sizes.',
    values: [
      { key: 'first', label: 'Teeth on the driver', unit: '', default: 12, min: 8, max: 48, step: 1 },
      { key: 'second', label: 'Teeth on the driven gear', unit: '', default: 36, min: 8, max: 48, step: 1 },
      { key: 'between', label: 'Teeth on one between', unit: '', default: 0, min: 0, max: 30, step: 1 },
      { key: 'speed', label: 'Driver turns', unit: 'a second', default: 0.4, min: 0, max: 2, step: 0.05 },
      { key: 'moment', label: 'Moment on the driver', unit: 'N m', default: 6, min: 0, max: 50, step: 0.5 },
    ],
    choices: [],
  },
  {
    view: 'tank',
    name: 'Pressure in a liquid',
    blurb: 'The pressure pushes every way at once, and grows with depth. The holes in the side say how much.',
    values: [
      { key: 'depth', label: 'Depth of the gauge', unit: 'm', default: 0.5, min: 0, max: 2, step: 0.05 },
      { key: 'gravity', label: 'Gravitational field strength', unit: 'N/kg', default: 9.8, min: 1, max: 25, step: 0.1 },
      { key: 'air', label: 'Count the air above', unit: '', default: 0, min: 0, max: 1, step: 1, toggle: 'The atmosphere pushes down on the surface with 101 kPa of its own.' },
      { key: 'holes', label: 'Holes in the side', unit: '', default: 1, min: 0, max: 1, step: 1, toggle: 'Three, at different depths.' },
    ],
    choices: [{ key: 'liquid', label: 'Liquid', default: 'water', options: liquids }],
  },
  {
    view: 'float',
    name: 'Floating and sinking',
    blurb: 'The liquid pushes harder on the bottom than on the top, and the difference is the upthrust. Press play to let go.',
    values: [
      { key: 'side', label: 'Side of the block', unit: 'cm', default: 20, min: 5, max: 40, step: 1 },
      { key: 'hollow', label: 'Hollow', unit: '%', default: 0, min: 0, max: 95, step: 1 },
      { key: 'from', label: 'Let go with its base at', unit: 'cm', default: 60, min: 0, max: 100, step: 1 },
    ],
    choices: [
      { key: 'solid', label: 'Block', default: 'wood', options: SOLIDS.map((s) => ({ value: s.id, label: s.name })) },
      { key: 'liquid', label: 'Liquid', default: 'water', options: liquids },
    ],
  },
  {
    view: 'orbit',
    name: 'Orbits',
    blurb: 'Gravity pulls straight towards the middle, and that is only enough to keep turning it.',
    values: [
      { key: 'earthAt', label: 'Distance from the middle of the Earth', unit: 'thousand km', default: 42.2, min: 6.6, max: 400, step: 0.1, log: true },
      { key: 'sunAt', label: 'Distance from the Sun', unit: 'AU', default: 1, min: 0.3, max: 31, step: 0.01, log: true },
      { key: 'speed', label: 'Speed, against what a circle needs', unit: '%', default: 100, min: 0, max: 160, step: 1 },
    ],
    choices: [
      {
        key: 'round',
        label: 'Round',
        default: 'earth',
        options: [
          { value: 'earth', label: 'The Earth' },
          { value: 'sun', label: 'The Sun' },
        ],
      },
    ],
  },
];
