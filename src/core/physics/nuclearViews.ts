/* What the views of the atoms and nuclei mode can be set to. */

import { NUCLIDES } from './nuclei';
import { ABSORBERS, SOURCES } from './radiation';
import type { ViewSpec } from './views';

export type NuclearView = 'atom' | 'levels' | 'scatter' | 'foil' | 'bench' | 'decay' | 'equation' | 'series' | 'chain';

const MODEL = {
  key: 'model',
  label: 'Model of the atom',
  default: 'nucleus',
  options: [
    { value: 'nucleus', label: 'Nucleus' },
    { value: 'pudding', label: 'Plum pudding' },
  ],
};
const ENERGY = { key: 'energy', label: 'Energy of each alpha', unit: 'MeV', default: 5.5, min: 2, max: 10, step: 0.1 };

export const NUCLEAR_VIEWS: ViewSpec<NuclearView>[] = [
  {
    view: 'atom',
    name: 'Build an atom',
    blurb: 'Protons say which element it is, neutrons which isotope, and electrons whether it is an ion.',
    values: [
      { key: 'protons', label: 'Protons', unit: '', default: 6, min: 1, max: 20, step: 1 },
      { key: 'neutrons', label: 'Neutrons', unit: '', default: 6, min: 0, max: 28, step: 1 },
      { key: 'electrons', label: 'Electrons', unit: '', default: 6, min: 0, max: 20, step: 1 },
    ],
    choices: [],
  },
  {
    view: 'levels',
    name: 'Electrons changing level',
    blurb: 'A hydrogen atom. Radiation of just the right energy lifts its electron, and it gives the same out again when it falls back.',
    values: [
      { key: 'lower', label: 'Lower level', unit: '', default: 2, min: 1, max: 5, step: 1 },
      { key: 'upper', label: 'Upper level', unit: '', default: 3, min: 2, max: 6, step: 1 },
    ],
    choices: [],
  },
  {
    view: 'scatter',
    name: 'Alphas past one nucleus',
    blurb: 'A few alpha particles a long way inside one gold atom. Nearly all of them miss by miles.',
    values: [
      { key: 'miss', label: 'The bright one misses by', unit: 'fm', default: 20, min: 0, max: 180, step: 1 },
      ENERGY,
      { key: 'charge', label: 'Protons in the nucleus', unit: '', default: 79, min: 6, max: 92, step: 1 },
    ],
    choices: [MODEL],
  },
  {
    view: 'foil',
    name: 'The gold foil experiment',
    blurb: 'Two thousand alphas a second at a sheet of gold leaf, and a screen all the way round.',
    values: [
      { key: 'thickness', label: 'Thickness of the foil', unit: 'µm', default: 0.4, min: 0.1, max: 2, step: 0.1 },
      ENERGY,
      { key: 'sample', label: 'Another go', unit: '', default: 1, min: 1, max: 50, step: 1 },
    ],
    choices: [MODEL],
  },
  {
    view: 'bench',
    name: 'What stops radiation',
    blurb: 'A source, a detector and something to put between them.',
    values: [
      { key: 'distance', label: 'Distance to the detector', unit: 'cm', default: 3, min: 1, max: 100, step: 0.5, log: true },
      { key: 'thickness', label: 'Thickness', unit: 'mm', default: 1, min: 0.1, max: 100, step: 0.1, log: true },
      { key: 'background', label: 'Background radiation', unit: '', default: 1, min: 0, max: 1, step: 1, toggle: 'The few counts there would be with no source at all.' },
      { key: 'sample', label: 'Another go', unit: '', default: 1, min: 1, max: 50, step: 1 },
    ],
    choices: [
      { key: 'source', label: 'Radiation', default: 'alpha', options: SOURCES.map((s) => ({ value: s.kind, label: s.name })) },
      { key: 'absorber', label: 'In the way', default: 'none', options: ABSORBERS.map((a) => ({ value: a.id, label: a.name })) },
    ],
  },
  {
    view: 'decay',
    name: 'Random decay',
    blurb: 'Every nucleus has the same chance of going in every second. Which goes next, nobody can say; how many will be left, anybody can.',
    values: [
      { key: 'count', label: 'Nuclei to begin with', unit: '', default: 400, min: 4, max: 900, step: 1 },
      { key: 'halfLife', label: 'Half-life', unit: 's', default: 5, min: 1, max: 20, step: 0.5 },
      { key: 'sample', label: 'Another go', unit: '', default: 1, min: 1, max: 50, step: 1 },
    ],
    choices: [],
  },
  {
    view: 'equation',
    name: 'Decay equations',
    blurb: 'The numbers along the top add up, and so do the numbers along the bottom.',
    values: [],
    choices: [
      { key: 'nuclide', label: 'Nucleus', default: 'Ra-226', options: NUCLIDES.map((n) => ({ value: n.id, label: n.id })) },
      {
        key: 'answer',
        label: 'New nucleus',
        default: 'shown',
        options: [
          { value: 'shown', label: 'Shown' },
          { value: 'hidden', label: 'Work it out' },
        ],
      },
    ],
  },
  {
    view: 'series',
    name: 'From uranium to lead',
    blurb: 'Fourteen decays, one after another. An alpha is two steps left and four down; a beta is one step right.',
    values: [{ key: 'step', label: 'Decays so far', unit: '', default: 0, min: 0, max: 14, step: 1 }],
    choices: [],
  },
  {
    view: 'chain',
    name: 'Chain reactions',
    blurb: 'Neutrons split nuclei, and each split sends out more neutrons. The control rods can be moved while it runs.',
    values: [
      { key: 'rods', label: 'Control rods in', unit: '%', default: 57, min: 0, max: 100, step: 1 },
      { key: 'across', label: 'Nuclei across', unit: '', default: 12, min: 4, max: 18, step: 1 },
      { key: 'sample', label: 'Another go', unit: '', default: 1, min: 1, max: 50, step: 1 },
    ],
    choices: [
      {
        key: 'pile',
        label: 'In',
        default: 'nuclei',
        options: [
          { value: 'nuclei', label: 'A lump of uranium' },
          { value: 'reactor', label: 'A reactor' },
        ],
      },
    ],
  },
];

