// Sunset GP — every tuning number, colour and car in one place.
// The world is a fixed 2600x1800 circuit; the renderer scales and pans a
// camera over it, so no rule below depends on the screen size.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Logical canvas size the HUD is laid out for. */
export const VIEW = { width: 1280, height: 720 };

/** The circuit: control points of the closed loop, in world units. The first
 * point sits mid-way along the start straight, so the grid forms on the
 * straight and the cars launch cleanly. */
export const TRACK_POINTS = [
  [1120, 1470], [1920, 1450], [2290, 1330], [2410, 1010], [2290, 700],
  [1970, 555], [1500, 615], [1250, 830], [1020, 615], [700, 555],
  [420, 760], [375, 1080], [560, 1310], [480, 1420],
];

/** Half the asphalt width, in world units. */
export const TRACK_HALF_WIDTH = 58;
/** How far past the asphalt the grass runs before the tyre wall. */
export const RUNOFF = 42;

export const RACE = {
  laps: 3,
  /** Seconds a lapped AI may trail before it is placed, not timed out. */
  maxRaceSeconds: 240,
};

/** The three cars the player can pick: same chassis, different character. */
export const CAR_DEFS = [
  {
    id: 'strada', name: 'STRADA', tag: 'Balanced · easy to drive',
    color: '#e8392e', dark: '#8f1d15', accent: '#ffd23e',
    topSpeed: 430, accel: 300, brake: 480, grip: 7.2, turn: 2.9,
  },
  {
    id: 'veloce', name: 'VELOCE', tag: 'Top speed · loose rear',
    color: '#2470ff', dark: '#123a8f', accent: '#7fe7ff',
    topSpeed: 478, accel: 268, brake: 450, grip: 6.1, turn: 2.7,
  },
  {
    id: 'apex', name: 'APEX', tag: 'Grip · corners like glue',
    color: '#12b76a', dark: '#0a5c38', accent: '#eaffea',
    topSpeed: 405, accel: 322, brake: 520, grip: 8.6, turn: 3.15,
  },
];

/** The five AI rivals: name, colour, and how they drive. */
export const AI_DRIVERS = [
  { name: 'MARA', color: '#ff9f1c', dark: '#8a5200', skill: 0.99, bravery: 0.92, wobble: 0.010 },
  { name: 'JUNO', color: '#b388ff', dark: '#4d2a86', skill: 0.97, bravery: 0.88, wobble: 0.014 },
  { name: 'KAI', color: '#ff5d8f', dark: '#7d1f45', skill: 0.95, bravery: 0.95, wobble: 0.018 },
  { name: 'OTTO', color: '#e8e8e8', dark: '#6f6f6f', skill: 0.93, bravery: 0.82, wobble: 0.022 },
  { name: 'RUE', color: '#2ec4b6', dark: '#0f5b54', skill: 0.90, bravery: 0.86, wobble: 0.026 },
];

export const COLORS = {
  grassLight: '#3f9e4d',
  grassDark: '#378a44',
  asphalt: '#3a3f46',
  asphaltEdge: '#f2f2f2',
  curbRed: '#d7263d',
  curbWhite: '#f5f5f5',
  dirt: '#8a6b46',
  tree: '#1e6b2e',
  treeDark: '#155226',
  grandstand: '#5b6b7a',
  hudPanel: 'rgba(10, 14, 20, 0.72)',
  hudText: '#ffffff',
  hudDim: '#b8c4d0',
  gold: '#ffd23e',
};
