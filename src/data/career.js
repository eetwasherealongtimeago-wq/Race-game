// Career championships. Circuit rounds are races against a field; rally rounds are
// events of one or more stages, classified on total time against the rival crews.
// Points follow the usual 25-18-15-12-10-8-6-4-2-1 scale; prize money is paid per round.
import { CARS, gridPaints } from './cars.js';
import { DRIVERS } from '../ai/driver.js';

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

const ids = (...a) => a;
export const CHAMPIONSHIPS = [
  {
    id: 'van', name: 'Van Sprint', kind: 'circuit', cars: ids('express_van'), prize: [3200, 2200, 1500, 1100, 800, 600, 400, 300, 200, 100], bonus: 6000,
    rounds: [
      { location: 'club', layout: 'club', laps: 3, time: 'morning', weather: 'cloudy' },
      { location: 'circuit', layout: 'gp_r', laps: 2, time: 'afternoon', weather: 'clear' },
      { location: 'club', layout: 'club_r', laps: 4, time: 'dusk', weather: 'overcast' },
    ],
  },
  {
    id: 'historic', name: 'Historic Saloons', kind: 'circuit', cars: ids('beetle', 'mini_cooper_s', 'golf_gti', 'ae86', 'datsun_240z'), prize: [4200, 2900, 2000, 1400, 1000, 800, 500, 400, 300, 200], bonus: 9000,
    rounds: [
      { location: 'club', layout: 'club', laps: 4, time: 'morning', weather: 'clear' },
      { location: 'circuit', layout: 'gp_r', laps: 3, time: 'noon', weather: 'cloudy' },
      { location: 'club', layout: 'club_r', laps: 5, time: 'afternoon', weather: 'rain' },
      { location: 'circuit', layout: 'gp', laps: 3, time: 'dusk', weather: 'clear' },
    ],
  },
  {
    id: 'gravel', name: 'Gravel Trophy', kind: 'rally', cars: ids('mini_cooper_s', 'beetle', 'golf_gti', 'ae86'), prize: [5000, 3400, 2400, 1700, 1200, 900, 600, 500, 300, 200], bonus: 10000,
    rounds: [
      { location: 'rally', stages: ['pinhal', 'pinhal_r'], time: 'morning', weather: 'clear' },
      { location: 'lakes', stages: ['harju', 'harju_r'], time: 'afternoon', weather: 'cloudy' },
      { location: 'rally', stages: ['pinhal_r', 'aldeia'], time: 'noon', weather: 'rain' },
    ],
  },
  {
    id: 'front', name: 'Front Drive Cup', kind: 'circuit', cars: ids('golf_gti', 'civic_ek9', 'focus_rs'), prize: [7000, 4800, 3300, 2400, 1700, 1300, 900, 700, 400, 300], bonus: 15000,
    rounds: [
      { location: 'club', layout: 'club', laps: 6, time: 'morning', weather: 'clear' },
      { location: 'circuit', layout: 'gp', laps: 3, time: 'afternoon', weather: 'cloudy' },
      { location: 'forest', layout: 'ring', laps: 2, time: 'noon', weather: 'clear' },
      { location: 'club', layout: 'club_r', laps: 7, time: 'dusk', weather: 'rain' },
    ],
  },
  {
    id: 'rwd', name: 'Rear Drive Series', kind: 'circuit', cars: ids('ae86', 's14', 'm3_e30', 'clio_v6', 'supra', 'rx7_fd', 'm3_e46'), prize: [9000, 6200, 4300, 3000, 2200, 1600, 1200, 800, 600, 400], bonus: 20000,
    rounds: [
      { location: 'circuit', layout: 'gp', laps: 4, time: 'afternoon', weather: 'clear' },
      { location: 'club', layout: 'club_r', laps: 7, time: 'morning', weather: 'fog' },
      { location: 'city', layout: 'east', laps: 1, time: 'night', weather: 'clear' },
      { location: 'forest', layout: 'ring_r', laps: 2, time: 'afternoon', weather: 'rain' },
    ],
  },
  {
    id: 'night', name: 'Minato Night Series', kind: 'circuit', cars: ids('s14', 'rx7_fd', 'supra', 'r34', 'nsx_r'), prize: [12000, 8300, 5700, 4100, 2900, 2200, 1600, 1100, 800, 500], bonus: 26000,
    rounds: [
      { location: 'city', layout: 'east', laps: 2, time: 'night', weather: 'clear' },
      { location: 'city', layout: 'west', laps: 2, time: 'night', weather: 'rain' },
      { location: 'city', layout: 'east', laps: 2, time: 'dusk', weather: 'clear' },
      { location: 'city', layout: 'west', laps: 3, time: 'night', weather: 'clear' },
    ],
  },
  {
    id: 'hill', name: 'Takamori Hill Series', kind: 'rally', cars: ids('civic_ek9', 'elise_s', 'evo6', 'impreza_22b', 'r34', 'm3_e46'), prize: [14000, 9700, 6600, 4700, 3400, 2500, 1800, 1300, 900, 600], bonus: 30000,
    rounds: [
      { location: 'pass', stages: ['lower', 'lower_r'], time: 'morning', weather: 'clear' },
      { location: 'pass', stages: ['climb'], time: 'afternoon', weather: 'cloudy' },
      { location: 'pass', stages: ['descent'], time: 'dawn', weather: 'fog' },
      { location: 'pass', stages: ['climb', 'descent'], time: 'dusk', weather: 'clear' },
    ],
  },
  {
    id: 'groupb', name: 'Four-Wheel Drive Rally', kind: 'rally', cars: ids('sport_quattro', 'delta_evo', 'evo6', 'impreza_22b'), prize: [16000, 11000, 7600, 5400, 3900, 2900, 2100, 1500, 1000, 600], bonus: 36000,
    rounds: [
      { location: 'rally', stages: ['pinhal', 'aldeia'], time: 'morning', weather: 'cloudy' },
      { location: 'lakes', stages: ['jarvi', 'harju_r'], time: 'dusk', weather: 'clear' },
      { location: 'pass', stages: ['climb', 'descent'], time: 'afternoon', weather: 'rain' },
      { location: 'rally', stages: ['full_r'], time: 'night', weather: 'clear' },
    ],
  },
  {
    id: 'classicgt', name: 'Classic GT', kind: 'circuit', cars: ids('boss_302', 'e_type', 'miura', 'cobra427'), prize: [18000, 12400, 8600, 6100, 4400, 3200, 2300, 1700, 1200, 700], bonus: 40000,
    rounds: [
      { location: 'circuit', layout: 'gp', laps: 4, time: 'noon', weather: 'clear' },
      { location: 'forest', layout: 'ring', laps: 2, time: 'dusk', weather: 'cloudy' },
      { location: 'club', layout: 'club', laps: 8, time: 'afternoon', weather: 'overcast' },
    ],
  },
  {
    id: 'sports', name: 'Sports Car Cup', kind: 'circuit', cars: ids('elise_s', 'nsx_r', 'f355', 'viper_gts'), prize: [19000, 13100, 9000, 6400, 4700, 3400, 2500, 1800, 1200, 800], bonus: 42000,
    rounds: [
      { location: 'club', layout: 'club_r', laps: 8, time: 'morning', weather: 'clear' },
      { location: 'forest', layout: 'ring_r', laps: 3, time: 'afternoon', weather: 'clear' },
      { location: 'circuit', layout: 'gp', laps: 5, time: 'noon', weather: 'rain' },
      { location: 'city', layout: 'west', laps: 2, time: 'dusk', weather: 'clear' },
    ],
  },
  {
    id: 'raid', name: 'Serra Alta Raid', kind: 'rally', cars: ids('hoggar', 'ranger_dakar'), prize: [20000, 13800, 9500, 6800, 4900, 3600, 2600, 1900, 1300, 800], bonus: 45000,
    rounds: [
      { location: 'rally', stages: ['full'], time: 'morning', weather: 'clear' },
      { location: 'lakes', stages: ['kivi'], time: 'afternoon', weather: 'storm' },
      { location: 'rally', stages: ['aldeia', 'pinhal_r'], time: 'dawn', weather: 'fog' },
    ],
  },
  {
    id: 'wrc', name: 'World Rally Car', kind: 'rally', cars: ids('polo_wrc', 'xsara_wrc'), prize: [30000, 20500, 14200, 10100, 7400, 5400, 3900, 2800, 1900, 1200], bonus: 70000,
    rounds: [
      { location: 'rally', stages: ['pinhal', 'aldeia', 'pinhal_r'], time: 'morning', weather: 'clear' },
      { location: 'lakes', stages: ['kivi', 'harju'], time: 'afternoon', weather: 'rain' },
      { location: 'pass', stages: ['climb', 'descent'], time: 'dusk', weather: 'cloudy' },
      { location: 'rally', stages: ['full', 'full_r'], time: 'night', weather: 'clear' },
    ],
  },
  {
    id: 'super', name: 'Supercar Challenge', kind: 'circuit', cars: ids('gt2_993', 'ford_gt', 'amg_gtr', 'gt3_992', 'f40', 'huracan', 'carrera_gt', 'mclaren_720s'), prize: [36000, 25000, 17100, 12200, 8800, 6500, 4700, 3400, 2300, 1400], bonus: 85000,
    rounds: [
      { location: 'circuit', layout: 'gp', laps: 5, time: 'afternoon', weather: 'clear' },
      { location: 'forest', layout: 'ring', laps: 3, time: 'morning', weather: 'cloudy' },
      { location: 'city', layout: 'east', laps: 2, time: 'night', weather: 'clear' },
      { location: 'club', layout: 'club', laps: 10, time: 'noon', weather: 'overcast' },
      { location: 'forest', layout: 'ring_r', laps: 3, time: 'dusk', weather: 'rain' },
    ],
  },
  {
    id: 'proto', name: 'Prototype Endurance', kind: 'circuit', cars: ids('gt1_98', 'gt_one', 'p919'), prize: [45000, 31000, 21500, 15200, 11000, 8100, 5800, 4200, 2900, 1800], bonus: 100000,
    rounds: [
      { location: 'circuit', layout: 'gp', laps: 6, time: 'afternoon', weather: 'clear' },
      { location: 'forest', layout: 'ring', laps: 4, time: 'dusk', weather: 'overcast' },
      { location: 'circuit', layout: 'gp_r', laps: 8, time: 'night', weather: 'rain' },
    ],
  },
  {
    id: 'groupc', name: 'Group C', kind: 'circuit', cars: ids('porsche_962c', 'sauber_c9', 'jaguar_xjr9', 'mazda_787b', 'nissan_r89c'), prize: [60000, 41500, 28500, 20500, 14700, 10800, 7800, 5600, 3800, 2400], bonus: 140000,
    rounds: [
      { location: 'circuit', layout: 'gp', laps: 6, time: 'afternoon', weather: 'clear' },
      { location: 'forest', layout: 'ring_r', laps: 4, time: 'morning', weather: 'cloudy' },
      { location: 'city', layout: 'east', laps: 3, time: 'dusk', weather: 'rain' },
      { location: 'forest', layout: 'ring', laps: 5, time: 'night', weather: 'clear' },
    ],
  },
  {
    id: 'hyper', name: 'Hypercar Trophy', kind: 'circuit', cars: ids('mclaren_f1', 'laferrari', 'porsche_918', 'mclaren_p1', 'jesko', 'chiron_ss', 'valkyrie'), prize: [80000, 55000, 38000, 27000, 19600, 14400, 10400, 7500, 5100, 3200], bonus: 200000,
    rounds: [
      { location: 'city', layout: 'west', laps: 2, time: 'noon', weather: 'clear' },
      { location: 'forest', layout: 'ring', laps: 3, time: 'afternoon', weather: 'overcast' },
      { location: 'city', layout: 'east', laps: 3, time: 'night', weather: 'clear' },
      { location: 'circuit', layout: 'gp_r', laps: 6, time: 'dawn', weather: 'fog' },
    ],
  },
];
export const CHAMP_BY_ID = Object.fromEntries(CHAMPIONSHIPS.map(c => [c.id, c]));

export const eligible = (champ, carId) => champ.cars.includes(carId);

// Field for a championship: drivers keep their seats and cars for the whole season.
export function championshipField(champ, n = 9) {
  const seed = [...champ.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296);
  const drivers = DRIVERS.slice().sort(() => rnd() - 0.5).slice(0, n);
  const shift = Math.floor(rnd() * champ.cars.length);
  const ids = drivers.map((p, i) => champ.cars[(i + shift) % champ.cars.length]);
  const paints = gridPaints(ids, rnd);
  return drivers.map((p, i) => ({ persona: p, name: p.name, carId: ids[i], paint: paints[i], number: i + 2 }));
}

export const carsInClass = cls => CARS.filter(c => c.cls === cls);
