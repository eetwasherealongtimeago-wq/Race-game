// Ground surfaces and tyre compounds.
// grip: peak friction multiplier per tyre type. kp/ap: slip at peak (ratio, tan of angle).
// shape: Pacejka C (lower = flatter plateau past the peak, typical of loose surfaces).

export const TYRES = ['road', 'sport', 'slick', 'gravel', 'offroad', 'vintage'];

export const SURF = {
  ASPHALT: 0, KERB: 1, CONCRETE: 2, GRAVEL: 3, DIRT: 4, GRASS: 5, SAND: 6, MUD: 7, FOREST: 8,
  TARMAC: 9, WATER: 10, RUMBLE: 11,
};

const S = (name, grip, o) => ({ name, grip, kp: 0.1, ap: 0.135, shape: 1.45, roll: 0.012, sink: 0, rough: 0.0, loose: 0, wetLoss: 0.3, ...o });

// grip order: road, sport, slick, gravel, offroad, vintage
export const SURFACES = [];
SURFACES[SURF.ASPHALT] = S('asphalt', [0.95, 1.02, 1.2, 0.87, 0.82, 0.85], { rough: 0.15, wetLoss: 0.3 });
SURFACES[SURF.KERB] = S('kerb', [0.87, 0.93, 1.03, 0.83, 0.78, 0.76], { rough: 0.6, wetLoss: 0.45 });
SURFACES[SURF.CONCRETE] = S('concrete', [0.9, 0.95, 1.06, 0.85, 0.8, 0.78], { rough: 0.2, wetLoss: 0.35 });
SURFACES[SURF.GRAVEL] = S('gravel', [0.6, 0.57, 0.46, 0.8, 0.76, 0.58], { kp: 0.2, ap: 0.21, shape: 1.12, roll: 0.03, sink: 0.04, rough: 0.55, loose: 1, wetLoss: 0.1 });
SURFACES[SURF.DIRT] = S('dirt', [0.62, 0.59, 0.47, 0.78, 0.78, 0.6], { kp: 0.18, ap: 0.2, shape: 1.15, roll: 0.028, sink: 0.02, rough: 0.5, loose: 0.8, wetLoss: 0.25 });
SURFACES[SURF.GRASS] = S('grass', [0.5, 0.48, 0.4, 0.6, 0.64, 0.5], { kp: 0.16, ap: 0.18, shape: 1.2, roll: 0.05, sink: 0.05, rough: 0.7, loose: 0.4, wetLoss: 0.35 });
SURFACES[SURF.SAND] = S('sand', [0.5, 0.48, 0.42, 0.62, 0.66, 0.5], { kp: 0.25, ap: 0.24, shape: 1.05, roll: 0.12, sink: 0.35, rough: 0.6, loose: 1, wetLoss: 0 });
SURFACES[SURF.MUD] = S('mud', [0.38, 0.36, 0.3, 0.52, 0.56, 0.38], { kp: 0.22, ap: 0.22, shape: 1.05, roll: 0.06, sink: 0.12, rough: 0.5, loose: 1, wetLoss: 0 });
SURFACES[SURF.FOREST] = S('forest floor', [0.52, 0.5, 0.42, 0.66, 0.68, 0.5], { kp: 0.18, ap: 0.2, shape: 1.12, roll: 0.06, sink: 0.06, rough: 0.9, loose: 0.6, wetLoss: 0.2 });
SURFACES[SURF.TARMAC] = S('tarmac', [0.91, 0.98, 1.1, 0.85, 0.8, 0.83], { rough: 0.3, wetLoss: 0.33 });
SURFACES[SURF.WATER] = S('water', [0.55, 0.52, 0.4, 0.6, 0.62, 0.5], { kp: 0.16, ap: 0.18, shape: 1.2, roll: 0.05, sink: 0.25, rough: 0.3, loose: 0, wetLoss: 0 });
SURFACES[SURF.RUMBLE] = S('rumble strip', [0.85, 0.9, 0.98, 0.82, 0.78, 0.76], { rough: 0.9, wetLoss: 0.45 });

// Tyre construction (pull: how much harder a tyre drives and brakes than it corners): slicks peak earlier and drop off harder; off-road tyres are tall and soft.
export const TYRE_TYPES = {
  road: { pull: 1.07, kp: 1.0, ap: 1.0, shape: 1.0, relaxX: 0.14, relaxY: 0.42, loadSens: 0.11 },
  sport: { pull: 1.13, kp: 0.95, ap: 0.92, shape: 1.02, relaxX: 0.12, relaxY: 0.36, loadSens: 0.11 },
  slick: { pull: 1.18, kp: 0.8, ap: 0.78, shape: 1.06, relaxX: 0.1, relaxY: 0.3, loadSens: 0.14 },
  gravel: { pull: 1.05, kp: 1.15, ap: 1.15, shape: 0.97, relaxX: 0.16, relaxY: 0.5, loadSens: 0.1 },
  offroad: { pull: 1.05, kp: 1.25, ap: 1.25, shape: 0.95, relaxX: 0.2, relaxY: 0.6, loadSens: 0.09 },
  vintage: { pull: 1.05, kp: 1.1, ap: 1.15, shape: 0.98, relaxX: 0.15, relaxY: 0.5, loadSens: 0.1 },
};

export function tyreIndex(type) {
  const i = TYRES.indexOf(type);
  return i < 0 ? 0 : i;
}
