// config.js — constants and data: the 3 tracks, the 3 player cars, the 7 rivals.
// Every name, track shape and car here is original work for Ember Coast Grand Prix.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;
export const TOTAL_LAPS = 3;
export const CAR_COUNT = 8;

// World units are pixels at zoom 1. Speeds are px/s; the HUD shows km/h = px/s * KMH.
export const KMH = 0.42;
export const CHECKPOINTS = 8;

// ---------------------------------------------------------------- tracks ----
// A track is a closed loop of control points. track.js smooths them into a
// centreline with Catmull-Rom and samples it. `boosts` are [start, end]
// fractions of the loop that give a speed boost (Neon Harbor only).
export const TRACKS = [
  {
    id: 'ember',
    name: 'Ember Coast Loop',
    tagline: 'Sunset beach oval — long start straight, one hairpin, one chicane',
    width: 116,
    ground: '#c98a4b',
    groundAlt: '#b5773d',
    sea: '#e2703a',
    sky: '#2b1a33',
    asphalt: '#3a3a44',
    asphaltAlt: '#34343e',
    edge: '#f5ede0',
    grass: '#d9a05b',
    decor: 'beach',
    boosts: [],
    points: [
      [1400, 1740], [2400, 1740], [3050, 1620], [3320, 1280], [3220, 880],
      [2820, 640], [2320, 620], [2060, 820], [2140, 1080], [1880, 1240],
      [1500, 1120], [1180, 820], [920, 520], [620, 560], [460, 900],
      [420, 1300], [520, 1680],
    ],
  },
  {
    id: 'lantern',
    name: 'Lantern Pass',
    tagline: 'Mountain road — narrow S-curves in a row, brake early or else',
    width: 92,
    ground: '#4a5d3a',
    groundAlt: '#425233',
    sea: '#5d7a4a',
    sky: '#1c2733',
    asphalt: '#3c3c40',
    asphaltAlt: '#36363a',
    edge: '#e8e0c8',
    grass: '#556b42',
    decor: 'mountain',
    boosts: [],
    points: [
      [1150, 1620], [1750, 1380], [2150, 1620], [2650, 1330], [3050, 1520],
      [3300, 1120], [3050, 720], [2580, 620], [2180, 920], [1780, 700],
      [1380, 980], [1000, 720], [620, 920], [470, 1220], [520, 1500],
    ],
  },
  {
    id: 'neon',
    name: 'Neon Harbor',
    tagline: 'Night city circuit — 90-degree corners, long straight, glowing boost strip',
    width: 104,
    ground: '#16181f',
    groundAlt: '#12141a',
    sea: '#0e1420',
    sky: '#0a0a14',
    asphalt: '#2e2e38',
    asphaltAlt: '#282832',
    edge: '#37e0ff',
    grass: '#1b1e28',
    decor: 'city',
    boosts: [[0.015, 0.115]],
    points: [
      [1800, 1660], [2950, 1660], [3260, 1320], [3260, 720], [2920, 560],
      [1750, 560], [1420, 860], [1420, 1160], [1040, 1160], [1040, 780],
      [680, 620], [560, 1080], [600, 1620],
    ],
  },
];

// ------------------------------------------------------------------ cars ----
// topSpeed px/s, accel px/s^2, brake px/s^2, grip lateral damping /s,
// steer yaw rate rad/s at full lock. Silhouettes differ per car.
export const CARS = [
  {
    id: 'comet',
    name: 'Comet',
    tagline: 'Balanced all-rounder',
    color: '#14b8a6',
    dark: '#0f766e',
    light: '#5eead4',
    topSpeed: 640,
    accel: 340,
    brake: 520,
    grip: 7.0,
    steer: 2.6,
    length: 46,
    width: 24,
    shape: 'coupe',
  },
  {
    id: 'falcon',
    name: 'Falcon',
    tagline: 'Fastest top speed, loosest grip',
    color: '#e11d48',
    dark: '#881337',
    light: '#fb7185',
    topSpeed: 700,
    accel: 310,
    brake: 480,
    grip: 5.8,
    steer: 2.4,
    length: 54,
    width: 22,
    shape: 'longnose',
  },
  {
    id: 'mule',
    name: 'Mule',
    tagline: 'Best grip and launch, lowest top speed',
    color: '#facc15',
    dark: '#a16207',
    light: '#fde047',
    topSpeed: 580,
    accel: 400,
    brake: 560,
    grip: 8.5,
    steer: 2.8,
    length: 44,
    width: 26,
    shape: 'boxy',
  },
];

// Rivals: name, colour, body shape, skill (target-speed factor), wobble.
export const RIVALS = [
  { name: 'Pip', color: '#f97316', dark: '#7c2d12', shape: 'coupe', skill: 0.96, wobble: 0.10 },
  { name: 'Sable', color: '#8b5cf6', dark: '#4c1d95', shape: 'longnose', skill: 0.94, wobble: 0.12 },
  { name: 'Rook', color: '#e5e7eb', dark: '#6b7280', shape: 'boxy', skill: 0.92, wobble: 0.14 },
  { name: 'Mira', color: '#ec4899', dark: '#831843', shape: 'coupe', skill: 0.90, wobble: 0.16 },
  { name: 'Juno', color: '#3b82f6', dark: '#1e3a8a', shape: 'longnose', skill: 0.88, wobble: 0.18 },
  { name: 'Ash', color: '#84cc16', dark: '#3f6212', shape: 'boxy', skill: 0.86, wobble: 0.20 },
  { name: 'Kip', color: '#06b6d4', dark: '#164e63', shape: 'coupe', skill: 0.84, wobble: 0.22 },
];

export const PLAYER_COLORS = ['#14b8a6', '#e11d48', '#facc15'];
