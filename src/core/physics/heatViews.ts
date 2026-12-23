/* What the views of the heating mode can be set to. */

import { SUBSTANCES, WALLS } from './heating';
import type { ViewSpec } from './views';

export type HeatView = 'states' | 'box' | 'heater' | 'wall' | 'plate' | 'earth';

const walls = WALLS.map((w) => ({ value: w.id, label: w.name }));

export const HEAT_VIEWS: ViewSpec<HeatView>[] = [
  {
    view: 'states',
    name: 'Solid, liquid and gas',
    blurb: 'The same particles in the same box at three temperatures. They attract one another; everything else follows.',
    values: [{ key: 'count', label: 'Particles in each', unit: '', default: 52, min: 20, max: 80, step: 1 }],
    choices: [],
  },
  {
    view: 'box',
    name: 'Particles and a heater',
    blurb: 'Heat them until they melt and fly apart, then cool them again. Change the heater while it is running.',
    values: [
      { key: 'heater', label: 'Heater, or cooler', unit: '', default: 2.5, min: -5, max: 5, step: 0.5 },
      { key: 'count', label: 'Particles', unit: '', default: 100, min: 30, max: 160, step: 1 },
    ],
    choices: [],
  },
  {
    view: 'heater',
    name: 'Heating a substance',
    blurb: 'A heater, a joulemeter and a thermometer, with real values for real substances.',
    values: [
      { key: 'mass', label: 'Mass', unit: 'kg', default: 1, min: 0.05, max: 5, step: 0.05 },
      { key: 'power', label: 'Heater power', unit: 'W', default: 50, min: 5, max: 3000, step: 5, log: true },
      { key: 'start', label: 'Starting temperature', unit: '°C', default: 20, min: -100, max: 150, step: 1 },
      { key: 'room', label: 'Room temperature', unit: '°C', default: 20, min: -20, max: 40, step: 1 },
      { key: 'slow', label: 'Slow heater', unit: '', default: 0, min: 0, max: 1, step: 1, toggle: 'It has to warm up itself first, as a real one does.' },
    ],
    choices: [
      { key: 'substance', label: 'Substance', default: 'aluminium', options: SUBSTANCES.map((s) => ({ value: s.id, label: s.name })) },
      {
        key: 'lagging',
        label: 'Wrapped in',
        default: 'perfect',
        options: [
          { value: 'none', label: 'Nothing' },
          { value: 'foam', label: 'Foam' },
          { value: 'perfect', label: 'Perfect' },
        ],
      },
      {
        key: 'programme',
        label: 'The heater',
        default: 'heat',
        options: [
          { value: 'heat', label: 'Heats' },
          { value: 'cool', label: 'Cools' },
          { value: 'both', label: 'There & back' },
        ],
      },
      {
        key: 'show',
        label: 'Picture',
        default: 'bench',
        options: [
          { value: 'bench', label: 'Bench' },
          { value: 'both', label: 'And its particles' },
        ],
      },
      {
        key: 'against',
        label: 'Graph against',
        default: 'energy',
        options: [
          { value: 'energy', label: 'Energy' },
          { value: 'time', label: 'Time' },
        ],
      },
    ],
  },
  {
    view: 'wall',
    name: 'Heat through a wall',
    blurb: 'Two rooms, alike but for their walls. Each second of the clock is an hour.',
    values: [
      { key: 'thicknessA', label: 'Thickness of wall A', unit: 'cm', default: 10, min: 0.5, max: 60, step: 0.5 },
      { key: 'thicknessB', label: 'Thickness of wall B', unit: 'cm', default: 30, min: 0.5, max: 60, step: 0.5 },
      { key: 'indoors', label: 'Indoors to begin with', unit: '°C', default: 20, min: 0, max: 40, step: 1 },
      { key: 'outdoors', label: 'Outdoors', unit: '°C', default: 0, min: -20, max: 40, step: 1 },
    ],
    choices: [
      { key: 'materialA', label: 'Wall A', default: 'brick', options: walls },
      { key: 'materialB', label: 'Wall B', default: 'brick', options: walls },
      {
        key: 'heating',
        label: 'Heating',
        default: 'off',
        options: [
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'Holds the room steady' },
        ],
      },
    ],
  },
  {
    view: 'plate',
    name: 'Warmed by radiation',
    blurb: 'A metal plate in front of a lamp. It absorbs radiation and gives out its own. Each second of the clock is a minute.',
    values: [
      { key: 'light', label: 'Radiation from the lamp', unit: 'W/m²', default: 800, min: 0, max: 2000, step: 10 },
      { key: 'absorbs', label: 'Share the surface absorbs', unit: '%', default: 90, min: 5, max: 100, step: 5 },
      { key: 'start', label: 'Starting temperature', unit: '°C', default: 20, min: -50, max: 200, step: 5 },
      { key: 'room', label: 'Everything round it', unit: '°C', default: 20, min: -50, max: 50, step: 5 },
    ],
    choices: [],
  },
  {
    view: 'earth',
    name: 'The Earth’s temperature',
    blurb: 'Sunlight in, infrared out, and air that catches some of it on the way. Each second of the clock is a year.',
    values: [
      { key: 'light', label: 'Sunlight', unit: 'W/m²', default: 1361, min: 900, max: 1800, step: 1 },
      { key: 'reflects', label: 'Sunlight reflected', unit: '%', default: 30, min: 0, max: 80, step: 1 },
      { key: 'air', label: 'Infrared the air absorbs', unit: '%', default: 78, min: 0, max: 100, step: 1 },
      { key: 'start', label: 'Starting temperature', unit: '°C', default: 15, min: -50, max: 60, step: 1 },
    ],
    choices: [],
  },
];

export const HEAT_VIEW_BY_ID = new Map(HEAT_VIEWS.map((v) => [v.view, v]));
