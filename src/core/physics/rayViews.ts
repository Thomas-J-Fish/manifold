/* The settings of the rays mode's views, as lists for the panel, the dials and
 * the saved file to be made from. The bench's own pieces are in optics.ts. */

import { TINTS } from './colour';
import { defaultChoices, defaultValues, type ViewSpec } from './views';

export type RayView = 'board' | 'lens' | 'colour' | 'earth';

export const RAY_VIEWS: ViewSpec<RayView>[] = [
  { view: 'board', name: 'Mirrors, blocks and prisms', blurb: 'A bench seen from above. Shine a ray box at things.', values: [], choices: [] },
  {
    view: 'lens',
    name: 'Lens ray diagrams',
    blurb: 'The three rays that find an image. Drag the object about, or change it here.',
    choices: [
      {
        key: 'kind',
        label: 'Lens',
        default: 'convex',
        options: [
          { value: 'convex', label: 'Convex' },
          { value: 'concave', label: 'Concave' },
        ],
      },
    ],
    values: [
      { key: 'focal', label: 'Focal length', unit: 'cm', default: 10, min: 2, max: 30, step: 0.5 },
      { key: 'object', label: 'Distance to the object', unit: 'cm', default: 25, min: 1, max: 60, step: 0.5 },
      { key: 'height', label: 'Height of the object', unit: 'cm', default: 4, min: 0.5, max: 10, step: 0.5 },
    ],
  },
  {
    view: 'colour',
    name: 'Colour and filters',
    blurb: 'White light is all the colours. A filter lets some through, a surface sends some back, and what is left is what you see.',
    values: [],
    choices: [
      { key: 'source', label: 'Light', default: 'white', options: TINTS.filter((t) => t.value !== 'black') },
      { key: 'first', label: 'First filter', default: 'white', options: TINTS.filter((t) => t.value !== 'black').map((t) => (t.value === 'white' ? { value: 'white', label: 'None' } : t)) },
      { key: 'second', label: 'Second filter', default: 'white', options: TINTS.filter((t) => t.value !== 'black').map((t) => (t.value === 'white' ? { value: 'white', label: 'None' } : t)) },
      { key: 'surface', label: 'Surface', default: 'red', options: TINTS },
    ],
  },
  {
    view: 'earth',
    name: 'Earthquake waves',
    blurb: 'P waves and S waves through the real Earth, layer by layer. What does not arrive says what is in the middle.',
    choices: [
      {
        key: 'waves',
        label: 'Waves',
        default: 'both',
        options: [
          { value: 'both', label: 'Both' },
          { value: 'P', label: 'P only' },
          { value: 'S', label: 'S only' },
        ],
      },
    ],
    values: [
      { key: 'station', label: 'Seismometer', unit: '°', default: 60, min: 5, max: 180, step: 1 },
      { key: 'rays', label: 'Rays each side', unit: '', default: 20, min: 4, max: 40, step: 1 },
    ],
  },
];

export const RAY_VIEW_BY_ID = new Map(RAY_VIEWS.map((v) => [v.view, v]));

export const defaultRayValues = (): Record<string, number> => defaultValues(RAY_VIEWS);
export const defaultRayChoices = (): Record<string, string> => defaultChoices(RAY_VIEWS);
