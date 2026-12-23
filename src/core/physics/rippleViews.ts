/* What the views of the ripples mode can be set to. */

import type { ViewSpec } from './views';

export type RippleView = 'tank' | 'shaking';

export const RIPPLE_VIEWS: ViewSpec<RippleView>[] = [
  {
    view: 'tank',
    name: 'Ripple tank',
    blurb: 'A shallow tray of water from above, and from the side underneath. The dipper makes the waves; how fast they go is up to the water.',
    values: [
      { key: 'frequency', label: 'Frequency', unit: 'Hz', default: 8, min: 3, max: 20, step: 0.5 },
      { key: 'depth', label: 'Depth of the water', unit: 'mm', default: 8, min: 1, max: 20, step: 0.5 },
      { key: 'shallow', label: 'Depth over the glass', unit: 'mm', default: 1.5, min: 0.5, max: 10, step: 0.5 },
      { key: 'gap', label: 'Width of the gap', unit: 'cm', default: 3, min: 0.5, max: 16, step: 0.5 },
      { key: 'slant', label: 'Turned by', unit: '°', default: 30, min: 0, max: 60, step: 1 },
      { key: 'answers', label: 'Wavelength and speed', unit: '', default: 1, min: 0, max: 1, step: 1, toggle: 'Off, and they are left to be measured with the ruler.' },
    ],
    choices: [
      {
        key: 'dipper',
        label: 'Dipper',
        default: 'straight',
        options: [
          { value: 'straight', label: 'Straight' },
          { value: 'point', label: 'One point' },
          { value: 'two', label: 'Two points' },
        ],
      },
      {
        key: 'obstacle',
        label: 'In the tank',
        default: 'none',
        options: [
          { value: 'none', label: 'Only water' },
          { value: 'shallow', label: 'A sheet of glass, to make it shallow' },
          { value: 'wall', label: 'A barrier' },
          { value: 'gap', label: 'A barrier with a gap' },
        ],
      },
    ],
  },
  {
    view: 'shaking',
    name: 'Particles in a wave',
    blurb: 'Watch one particle, and then watch the wave. The wave goes along; the particle never does.',
    values: [
      { key: 'size', label: 'Amplitude', unit: 'cm', default: 0.8, min: 0, max: 1.4, step: 0.05 },
      { key: 'wavelength', label: 'Wavelength', unit: 'cm', default: 10, min: 5, max: 20, step: 0.5 },
      { key: 'frequency', label: 'Frequency', unit: 'Hz', default: 0.5, min: 0.1, max: 1.5, step: 0.05 },
    ],
    choices: [
      {
        key: 'kind',
        label: 'Wave',
        default: 'sound',
        options: [
          { value: 'sound', label: 'Sound' },
          { value: 'rope', label: 'On a rope' },
          { value: 'water', label: 'On water' },
        ],
      },
    ],
  },
];
