// Car roster. Figures are period-correct approximations of the real cars.
// Torque curves are full-load (full boost for turbo engines), rpm -> Nm.
// Model-derived geometry (wheel positions, radius, body size) is merged in at load time.

const kw = hp => hp * 0.7457;

export const CLASSES = {
  rally: 'Rally',
  offroad: 'Off-road',
  sports: 'Sports',
  super: 'Supercar',
  hyper: 'Hypercar',
  prototype: 'Prototype',
  groupc: 'Group C',
  classic: 'Classic',
  utility: 'Utility',
};

const brakes = (mass, r, g, bias, hb = 0) => ({ torque: mass * 9.81 * g * r * 1.05, bias, handbrake: hb || mass * 1.6 });

export const CARS = [
  {
    id: 'polo_wrc', name: 'Volkswagen Polo R WRC', year: 2015, cls: 'rally', price: 220000,
    blurb: 'A World Rally Car: 1.6 turbo with anti-lag, sequential box, active-style diffs and long-travel dampers.',
    mass: 1200, weightFront: 0.56, cogHeight: 0.47, works: true,
    engine: { layout: 'i4', disp: 1.6, idle: 1100, limiter: 8500, shiftUp: 8200, inertia: 0.09,
      curve: [[0, 150], [1100, 230], [2500, 330], [3500, 400], [5000, 425], [6000, 377], [7000, 318], [8000, 255], [8800, 200]],
      turbo: { share: 0.55, lag: 0.22, spool: 2600, full: 3800, als: true }, fric0: 14, fric1: 6 },
    gearbox: { ratios: [2.92, 2.21, 1.79, 1.48, 1.26, 1.1], reverse: 3.0, final: 4.82, shiftTime: 0.06, type: 'sequential', straightCut: true },
    drive: 'AWD', diffs: { split: 0.5, center: { type: 'lsd', preload: 90, lock: 0.35 }, front: { type: 'lsd', preload: 60, lock: 0.35 }, rear: { type: 'lsd', preload: 90, lock: 0.5 } },
    susp: { freqF: 1.9, freqR: 2.0, dampF: 0.48, dampR: 0.48, bump: 0.13, droop: 0.15, arbF: 16000, arbR: 12000, rcF: 0.12, rcR: 0.14 },
    steer: { lock: 32 }, tyres: { type: 'gravel', options: ['gravel', 'sport'], grip: 1.04 },
    aero: { cd: 0.38, area: 1.95, clF: 0.25, clR: 0.45 },
    brakeG: 1.5, brakeBias: 0.6, hydroHandbrake: true,
    audio: { pipe: 2.4, muffler: 3800, rasp: 0.7, intake: 0.5, whine: 0.9, turbo: 0.5, bov: 0, crackle: 1.0 },
  },
  {
    id: 'sport_quattro', name: 'Audi Sport quattro', year: 1984, cls: 'rally', price: 92000,
    blurb: 'The short-wheelbase homologation special. Five cylinders, a big turbo and a lot of lag.',
    mass: 1300, weightFront: 0.6, cogHeight: 0.5,
    engine: { layout: 'i5', disp: 2.1, idle: 900, limiter: 7300, shiftUp: 7000, inertia: 0.16,
      curve: [[0, 120], [900, 160], [2500, 290], [3700, 350], [5000, 345], [6000, 335], [6700, 321], [7400, 280]],
      turbo: { share: 0.55, lag: 0.6, spool: 2800, full: 4200, als: false }, fric0: 14, fric1: 8 },
    gearbox: { ratios: [3.6, 2.13, 1.46, 1.09, 0.86], reverse: 3.5, final: 3.875, shiftTime: 0.24, type: 'manual' },
    drive: 'AWD', diffs: { split: 0.5, center: { type: 'lsd', preload: 40, lock: 0.3 }, front: { type: 'open' }, rear: { type: 'lsd', preload: 30, lock: 0.3 } },
    susp: { freqF: 1.75, freqR: 1.85, dampF: 0.42, dampR: 0.42, bump: 0.1, droop: 0.12, arbF: 18000, arbR: 9000, rcF: 0.1, rcR: 0.12 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'gravel'], grip: 1.0 },
    aero: { cd: 0.4, area: 1.9, clF: 0.05, clR: 0.1 },
    brakeG: 1.25, brakeBias: 0.63,
    audio: { pipe: 2.8, muffler: 2600, rasp: 0.55, intake: 0.45, whine: 0.2, turbo: 0.7, bov: 0.8, crackle: 0.4 },
  },
  {
    id: 'impreza_22b', name: 'Subaru Impreza 22B STi', year: 1998, cls: 'rally', price: 74000,
    blurb: 'A widened coupe built to celebrate three rally titles. Boxer rumble, driver-controlled centre diff.',
    mass: 1270, weightFront: 0.6, cogHeight: 0.48,
    engine: { layout: 'flat4', disp: 2.2, idle: 850, limiter: 7900, shiftUp: 7400, inertia: 0.14,
      curve: [[0, 120], [850, 160], [2000, 250], [3200, 363], [4500, 355], [6000, 328], [7000, 295], [8000, 255]],
      turbo: { share: 0.48, lag: 0.5, spool: 2400, full: 3600, als: false }, fric0: 13, fric1: 7 },
    gearbox: { ratios: [3.083, 1.944, 1.434, 1.1, 0.868], reverse: 3.55, final: 3.9, shiftTime: 0.22, type: 'manual' },
    drive: 'AWD', diffs: { split: 0.36, center: { type: 'lsd', preload: 40, lock: 0.3 }, front: { type: 'lsd', preload: 20, lock: 0.2 }, rear: { type: 'lsd', preload: 40, lock: 0.4 } },
    susp: { freqF: 1.85, freqR: 1.95, dampF: 0.42, dampR: 0.42, bump: 0.1, droop: 0.12, arbF: 18000, arbR: 12000, rcF: 0.1, rcR: 0.12 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'gravel'], grip: 1.0 },
    aero: { cd: 0.36, area: 1.95, clF: 0.04, clR: 0.12 },
    brakeG: 1.35, brakeBias: 0.64,
    audio: { pipe: 2.6, muffler: 2400, rasp: 0.5, intake: 0.5, whine: 0.2, turbo: 0.6, bov: 0.7, crackle: 0.3 },
  },
  {
    id: 'mini_cooper_s', name: 'Austin Mini Cooper S', year: 1965, cls: 'rally', price: 12500,
    blurb: 'Ten-inch wheels, front-wheel drive and a 1275 cc engine. Light enough to dance on loose surfaces.',
    mass: 650, weightFront: 0.62, cogHeight: 0.47,
    engine: { layout: 'i4', disp: 1.3, idle: 850, limiter: 7000, shiftUp: 6600, inertia: 0.1,
      curve: [[0, 50], [850, 72], [2000, 95], [3000, 108], [4500, 104], [5800, 94], [6600, 80], [7200, 66]], fric0: 6, fric1: 4 },
    gearbox: { ratios: [3.33, 2.09, 1.35, 1.0], reverse: 3.35, final: 3.765, shiftTime: 0.26, type: 'manual' },
    drive: 'FWD', diffs: { front: { type: 'open' } },
    susp: { freqF: 2.1, freqR: 2.2, dampF: 0.36, dampR: 0.36, bump: 0.07, droop: 0.08, arbF: 7000, arbR: 4000, rcF: 0.08, rcR: 0.12 },
    steer: { lock: 36 }, tyres: { type: 'vintage', options: ['vintage', 'gravel'], grip: 1.02 },
    aero: { cd: 0.42, area: 1.6, clF: -0.04, clR: -0.04 },
    brakeG: 1.05, brakeBias: 0.66,
    audio: { pipe: 2.0, muffler: 2000, rasp: 0.45, intake: 0.6, whine: 0.35, turbo: 0, bov: 0, crackle: 0.2 },
  },
  {
    id: 'hoggar', name: 'Peugeot Hoggar', year: 2003, cls: 'offroad', price: 118000,
    blurb: 'A carbon sand buggy concept with a turbodiesel driving each axle. Huge torque, huge travel.',
    mass: 1300, weightFront: 0.48, cogHeight: 0.62,
    engine: { layout: 'diesel', disp: 4.0, idle: 800, limiter: 4800, shiftUp: 4400, inertia: 0.32, diesel: true,
      curve: [[0, 250], [800, 380], [1500, 700], [2000, 800], [3000, 760], [4000, 632], [4600, 500], [5000, 380]],
      turbo: { share: 0.42, lag: 0.55, spool: 1300, full: 2100 }, fric0: 30, fric1: 14 },
    gearbox: { ratios: [3.8, 2.3, 1.55, 1.15, 0.9, 0.74], reverse: 3.6, final: 3.9, shiftTime: 0.2, type: 'sequential' },
    drive: 'AWD', diffs: { split: 0.5, center: { type: 'lsd', preload: 200, lock: 0.8 }, front: { type: 'lsd', preload: 80, lock: 0.4 }, rear: { type: 'lsd', preload: 100, lock: 0.5 } },
    susp: { freqF: 1.3, freqR: 1.4, dampF: 0.45, dampR: 0.45, bump: 0.18, droop: 0.2, arbF: 9000, arbR: 7000, rcF: 0.2, rcR: 0.22 },
    steer: { lock: 34 }, tyres: { type: 'offroad', options: ['offroad', 'gravel'], grip: 1.0 },
    aero: { cd: 0.6, area: 2.4, clF: 0, clR: 0 },
    brakeG: 1.2, brakeBias: 0.58,
    audio: { pipe: 2.2, muffler: 1800, rasp: 0.35, intake: 0.5, whine: 0.5, turbo: 0.8, bov: 0, crackle: 0 },
  },
  {
    id: 'ranger_dakar', name: 'Ford Ranger Dakar', year: 2014, cls: 'offroad', price: 165000,
    blurb: 'A rally-raid pickup: five-litre V8, quarter-metre of wheel travel and a cockpit built for the desert.',
    mass: 1900, weightFront: 0.55, cogHeight: 0.72,
    engine: { layout: 'v8', disp: 5.0, idle: 850, limiter: 7000, shiftUp: 6600, inertia: 0.22,
      curve: [[0, 250], [850, 330], [1500, 400], [3000, 500], [4250, 540], [5000, 500], [6000, 398], [6800, 340], [7200, 300]], fric0: 22, fric1: 11 },
    gearbox: { ratios: [3.5, 2.4, 1.8, 1.4, 1.15, 0.95], reverse: 3.4, final: 4.3, shiftTime: 0.09, type: 'sequential', straightCut: true },
    drive: 'AWD', diffs: { split: 0.5, center: { type: 'lsd', preload: 150, lock: 0.6 }, front: { type: 'lsd', preload: 80, lock: 0.4 }, rear: { type: 'lsd', preload: 120, lock: 0.6 } },
    susp: { freqF: 1.25, freqR: 1.3, dampF: 0.5, dampR: 0.5, bump: 0.2, droop: 0.22, arbF: 12000, arbR: 9000, rcF: 0.22, rcR: 0.25 },
    steer: { lock: 33 }, tyres: { type: 'offroad', options: ['offroad', 'gravel'], grip: 1.0 },
    aero: { cd: 0.55, area: 3.0, clF: 0, clR: 0.05 },
    brakeG: 1.2, brakeBias: 0.6,
    audio: { pipe: 3.2, muffler: 3000, rasp: 0.6, intake: 0.4, whine: 0.8, turbo: 0, bov: 0, crackle: 0.6 },
  },
  {
    id: 'rx7_fd', name: 'Mazda RX-7 Spirit R', year: 2002, cls: 'sports', price: 46000,
    blurb: 'The final edition of the twin-rotor, twin-turbo coupe. Low, balanced and happiest near the redline.',
    mass: 1270, weightFront: 0.5, cogHeight: 0.44,
    engine: { layout: 'rotary', disp: 1.3, idle: 900, limiter: 8200, shiftUp: 7900, inertia: 0.1,
      curve: [[0, 110], [900, 150], [2000, 210], [3500, 285], [5000, 314], [6500, 302], [7500, 272], [8300, 230]],
      turbo: { share: 0.5, lag: 0.45, spool: 2500, full: 4000 }, fric0: 10, fric1: 6 },
    gearbox: { ratios: [3.483, 2.015, 1.391, 1.0, 0.719], reverse: 3.288, final: 4.1, shiftTime: 0.2, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 50, lock: 0.45 } },
    susp: { freqF: 2.0, freqR: 2.1, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.09, arbF: 22000, arbR: 14000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport'], grip: 1.0 },
    aero: { cd: 0.31, area: 1.85, clF: 0.04, clR: 0.12 },
    brakeG: 1.35, brakeBias: 0.62,
    audio: { pipe: 2.6, muffler: 3200, rasp: 0.6, intake: 0.4, whine: 0.2, turbo: 0.6, bov: 0.6, crackle: 0.5 },
  },
  {
    id: 'ae86', name: 'Toyota Sprinter Trueno', year: 1985, cls: 'sports', price: 19000,
    blurb: 'A light rear-drive hatch with a revvy twin-cam four. Modest power, endless balance.',
    mass: 940, weightFront: 0.53, cogHeight: 0.48,
    engine: { layout: 'i4', disp: 1.6, idle: 850, limiter: 7800, shiftUp: 7500, inertia: 0.1,
      curve: [[0, 70], [850, 100], [1500, 115], [3000, 132], [5200, 149], [6600, 139], [7600, 118], [8000, 105]], fric0: 8, fric1: 5 },
    gearbox: { ratios: [3.587, 2.022, 1.384, 1.0, 0.861], reverse: 3.484, final: 4.3, shiftTime: 0.22, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 30, lock: 0.4 } },
    susp: { freqF: 1.9, freqR: 2.0, dampF: 0.4, dampR: 0.4, bump: 0.08, droop: 0.1, arbF: 14000, arbR: 9000, rcF: 0.06, rcR: 0.12 },
    steer: { lock: 34 }, tyres: { balance: 0.005, type: 'sport', options: ['sport', 'road'], grip: 0.98 },
    aero: { cd: 0.36, area: 1.75, clF: 0, clR: 0.02 },
    brakeG: 1.2, brakeBias: 0.62,
    audio: { pipe: 2.4, muffler: 3000, rasp: 0.55, intake: 0.65, whine: 0.2, turbo: 0, bov: 0, crackle: 0.3 },
  },
  {
    id: 'm3_e30', name: 'BMW M3 Sport Evolution', year: 1990, cls: 'sports', price: 52000,
    blurb: 'The touring-car homologation saloon: a high-revving four, a dogleg gearbox and a stiff, precise chassis.',
    mass: 1200, weightFront: 0.52, cogHeight: 0.48,
    engine: { layout: 'i4', disp: 2.5, idle: 900, limiter: 7400, shiftUp: 7150, inertia: 0.12,
      curve: [[0, 120], [900, 170], [1500, 190], [3000, 225], [4750, 245], [6750, 229], [7400, 205]], fric0: 12, fric1: 7 },
    gearbox: { ratios: [3.72, 2.4, 1.77, 1.26, 1.0], reverse: 4.23, final: 3.25, shiftTime: 0.22, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 40, lock: 0.25 } },
    susp: { freqF: 2.1, freqR: 2.2, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.09, arbF: 22000, arbR: 13000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.0 },
    aero: { cd: 0.33, area: 1.95, clF: 0.04, clR: 0.1 },
    brakeG: 1.3, brakeBias: 0.62,
    audio: { pipe: 2.8, muffler: 3200, rasp: 0.6, intake: 0.6, whine: 0.2, turbo: 0, bov: 0, crackle: 0.3 },
  },
  {
    id: 'golf_gti', name: 'Volkswagen Golf GTI', year: 1976, cls: 'sports', price: 15500,
    blurb: 'The original hot hatch. Fuel-injected 1.6, front-wheel drive, eight hundred kilos.',
    mass: 810, weightFront: 0.62, cogHeight: 0.5,
    engine: { layout: 'i4', disp: 1.6, idle: 850, limiter: 6900, shiftUp: 6500, inertia: 0.11,
      curve: [[0, 70], [850, 95], [3000, 128], [5000, 137], [6100, 127], [6900, 106]], fric0: 8, fric1: 5 },
    gearbox: { ratios: [3.45, 2.12, 1.44, 1.13, 0.91], reverse: 3.17, final: 3.9, shiftTime: 0.25, type: 'manual' },
    drive: 'FWD', diffs: { front: { type: 'open' } },
    susp: { freqF: 1.7, freqR: 1.9, dampF: 0.36, dampR: 0.36, bump: 0.08, droop: 0.1, arbF: 9000, arbR: 9000, rcF: 0.08, rcR: 0.12 },
    steer: { lock: 35 }, tyres: { type: 'road', options: ['road', 'sport'], grip: 1.0 },
    aero: { cd: 0.42, area: 1.8, clF: -0.03, clR: -0.02 },
    brakeG: 1.15, brakeBias: 0.66,
    audio: { pipe: 2.2, muffler: 2400, rasp: 0.4, intake: 0.5, whine: 0.25, turbo: 0, bov: 0, crackle: 0.15 },
  },
  {
    id: 'p919', name: 'Porsche 919 Hybrid', year: 2015, cls: 'prototype', price: 650000,
    blurb: 'Le Mans prototype: a 2.0 V4 turbo drives the rear, an electric motor adds drive to the front at speed.',
    mass: 875, weightFront: 0.45, cogHeight: 0.29,
    engine: { layout: 'v4', disp: 2.0, idle: 2500, limiter: 9800, shiftUp: 9500, inertia: 0.06,
      curve: [[0, 200], [2500, 300], [4000, 380], [6000, 420], [8000, 420], [9000, 390], [9800, 350]],
      turbo: { share: 0.35, lag: 0.18, spool: 3500, full: 5000, als: false }, fric0: 14, fric1: 6 },
    gearbox: { ratios: [2.8, 2.15, 1.75, 1.47, 1.27, 1.12, 1.0], reverse: 3.0, final: 3.4, shiftTime: 0.045, type: 'sequential', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 120, lock: 0.4 } },
    hybrid: { torque: 1800, minSpeed: 33 },
    susp: { freqF: 3.6, freqR: 3.8, dampF: 0.6, dampR: 0.6, bump: 0.04, droop: 0.05, arbF: 50000, arbR: 38000, rcF: 0.05, rcR: 0.08 },
    steer: { lock: 22 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 1.08 },
    aero: { cd: 0.42, area: 1.95, clF: 1.45, clR: 2.05 },
    brakeG: 1.9, brakeBias: 0.58,
    audio: { pipe: 2.0, muffler: 4200, rasp: 0.75, intake: 0.35, whine: 1.0, turbo: 0.35, bov: 0, crackle: 0.2, electric: 1 },
  },
  {
    id: 'gt1_98', name: 'Porsche 911 GT1', year: 1998, cls: 'prototype', price: 420000,
    blurb: 'A carbon-tub GT racer that won Le Mans outright. Twin-turbo flat six mounted mid-ship.',
    mass: 950, weightFront: 0.42, cogHeight: 0.34,
    engine: { layout: 'flat6', disp: 3.2, idle: 1200, limiter: 8200, shiftUp: 7900, inertia: 0.08,
      curve: [[0, 250], [1200, 330], [3000, 480], [4250, 600], [6000, 580], [7200, 537], [8200, 470]],
      turbo: { share: 0.5, lag: 0.32, spool: 3000, full: 4400 }, fric0: 16, fric1: 8 },
    gearbox: { ratios: [2.9, 2.1, 1.65, 1.36, 1.15, 1.0], reverse: 3.0, final: 3.44, shiftTime: 0.05, type: 'sequential', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 100, lock: 0.45 } },
    susp: { freqF: 3.1, freqR: 3.3, dampF: 0.58, dampR: 0.58, bump: 0.05, droop: 0.06, arbF: 42000, arbR: 30000, rcF: 0.05, rcR: 0.08 },
    steer: { lock: 24 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 1.04 },
    aero: { cd: 0.48, area: 1.9, clF: 0.95, clR: 1.55 },
    brakeG: 1.8, brakeBias: 0.6,
    audio: { pipe: 2.2, muffler: 4000, rasp: 0.7, intake: 0.4, whine: 0.9, turbo: 0.55, bov: 0.3, crackle: 0.5 },
  },
  {
    id: 'cobra427', name: 'AC Shelby Cobra 427', year: 1965, cls: 'classic', price: 128000,
    blurb: 'Seven litres of American V8 in a small British roadster. Very fast, very honest, very easy to spin.',
    mass: 1070, weightFront: 0.48, cogHeight: 0.45,
    engine: { layout: 'v8', disp: 7.0, idle: 750, limiter: 6600, shiftUp: 6200, inertia: 0.24,
      curve: [[0, 300], [750, 420], [1500, 520], [2500, 610], [3700, 650], [5000, 600], [6000, 505], [6600, 440]], fric0: 24, fric1: 12 },
    gearbox: { ratios: [2.32, 1.69, 1.29, 1.0], reverse: 2.32, final: 3.54, shiftTime: 0.3, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 30, lock: 0.3 } },
    susp: { freqF: 1.8, freqR: 1.9, dampF: 0.36, dampR: 0.36, bump: 0.08, droop: 0.1, arbF: 15000, arbR: 6000, rcF: 0.08, rcR: 0.12 },
    steer: { lock: 30 }, tyres: { type: 'vintage', options: ['vintage', 'road'], grip: 1.08 },
    aero: { cd: 0.53, area: 1.6, clF: -0.15, clR: -0.1 },
    brakeG: 1.1, brakeBias: 0.62,
    audio: { pipe: 3.0, muffler: 2600, rasp: 0.75, intake: 0.5, whine: 0.2, turbo: 0, bov: 0, crackle: 0.7 },
  },
  {
    id: 'miura', name: 'Lamborghini Miura P400', year: 1968, cls: 'classic', price: 155000,
    blurb: 'The first mid-engined supercar: a transverse V12 behind the cabin and six carburettors.',
    mass: 1250, weightFront: 0.42, cogHeight: 0.45,
    engine: { layout: 'v12', disp: 3.9, idle: 900, limiter: 7800, shiftUp: 7500, inertia: 0.13,
      curve: [[0, 160], [900, 220], [2000, 270], [3500, 330], [5100, 370], [7000, 356], [7800, 318]], fric0: 16, fric1: 9 },
    gearbox: { ratios: [2.52, 1.735, 1.225, 0.97, 0.815], reverse: 2.69, final: 4.08, shiftTime: 0.28, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 25, lock: 0.25 } },
    susp: { freqF: 1.7, freqR: 1.8, dampF: 0.36, dampR: 0.36, bump: 0.08, droop: 0.1, arbF: 14000, arbR: 9000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 30 }, tyres: { type: 'vintage', options: ['vintage', 'road'], grip: 1.05 },
    aero: { cd: 0.38, area: 1.7, clF: -0.22, clR: -0.05 },
    brakeG: 1.12, brakeBias: 0.6,
    audio: { pipe: 2.6, muffler: 3600, rasp: 0.55, intake: 0.85, whine: 0.3, turbo: 0, bov: 0, crackle: 0.35 },
  },
  {
    id: 'beetle', name: 'Volkswagen Beetle 1500', year: 1968, cls: 'classic', price: 8500,
    blurb: 'Air-cooled flat four in the tail, swing axles at the back. Slow, durable and lively when pushed.',
    mass: 840, weightFront: 0.42, cogHeight: 0.52,
    engine: { layout: 'flat4', disp: 1.5, idle: 850, limiter: 4900, shiftUp: 4500, inertia: 0.14, aircooled: true,
      curve: [[0, 55], [850, 80], [2000, 100], [2600, 105], [4200, 89], [4900, 74]], fric0: 7, fric1: 5 },
    gearbox: { ratios: [3.8, 2.06, 1.26, 0.89], reverse: 3.88, final: 4.125, shiftTime: 0.32, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'open' } },
    susp: { freqF: 1.5, freqR: 1.6, dampF: 0.32, dampR: 0.32, bump: 0.09, droop: 0.11, arbF: 6000, arbR: 0, rcF: 0.08, rcR: 0.3 },
    steer: { lock: 34 }, tyres: { type: 'vintage', options: ['vintage', 'gravel'], grip: 0.95 },
    aero: { cd: 0.48, area: 1.8, clF: -0.05, clR: -0.02 },
    brakeG: 0.95, brakeBias: 0.6,
    audio: { pipe: 1.8, muffler: 1800, rasp: 0.35, intake: 0.3, whine: 0.3, turbo: 0, bov: 0, crackle: 0.1 },
  },
  {
    id: 'express_van', name: 'Chevrolet Express Cargo Van', year: 2003, cls: 'utility', price: 16000,
    blurb: 'Two and a half tonnes of commercial van with a V8 and a four-speed automatic. Brake early.',
    mass: 2600, weightFront: 0.55, cogHeight: 0.85,
    engine: { layout: 'v8', disp: 4.8, idle: 650, limiter: 5700, shiftUp: 5200, inertia: 0.25,
      curve: [[0, 220], [650, 280], [1000, 300], [2500, 370], [4000, 400], [5200, 391], [5700, 350]], fric0: 20, fric1: 10 },
    gearbox: { ratios: [3.06, 1.63, 1.0, 0.7], reverse: 2.29, final: 3.73, shiftTime: 0.35, type: 'auto' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 10, lock: 0.5 } },
    susp: { freqF: 1.35, freqR: 1.5, dampF: 0.3, dampR: 0.32, bump: 0.1, droop: 0.12, arbF: 30000, arbR: 0, rcF: 0.12, rcR: 0.25 },
    steer: { lock: 38 }, tyres: { type: 'road', options: ['road', 'offroad'], grip: 0.95 },
    aero: { cd: 0.45, area: 4.3, clF: -0.05, clR: -0.05 },
    brakeG: 0.95, brakeBias: 0.65,
    audio: { pipe: 3.6, muffler: 1400, rasp: 0.3, intake: 0.35, whine: 0.3, turbo: 0, bov: 0, crackle: 0 },
  },

  // ---- Group C: ground-effect sports prototypes, 1987-1991
  {
    id: 'porsche_962c', name: 'Porsche 962C', year: 1989, cls: 'groupc', price: 390000,
    blurb: 'The customer team favourite of Group C. Twin-turbo flat six, venturi floor and a five-speed box.',
    mass: 900, weightFront: 0.4, cogHeight: 0.32,
    engine: { layout: 'flat6', disp: 3.0, idle: 1300, limiter: 8600, shiftUp: 8300, inertia: 0.07,
      curve: [[0, 250], [2000, 330], [3500, 480], [4500, 610], [5500, 650], [6500, 640], [7500, 610], [8200, 575], [8600, 520]],
      turbo: { share: 0.55, lag: 0.42, spool: 3200, full: 4800 }, fric0: 16, fric1: 8 },
    gearbox: { ratios: [2.4, 1.73, 1.36, 1.12, 0.96], reverse: 3.0, final: 3.6, shiftTime: 0.16, type: 'manual', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 90, lock: 0.45 } },
    susp: { freqF: 3.0, freqR: 3.2, dampF: 0.56, dampR: 0.56, bump: 0.05, droop: 0.06, arbF: 40000, arbR: 30000, rcF: 0.04, rcR: 0.07 },
    steer: { lock: 22 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 0.98 },
    aero: { cd: 0.55, area: 1.85, clF: 0.95, clR: 1.35 },
    brakeG: 1.7, brakeBias: 0.58,
    audio: { pipe: 2.4, muffler: 4200, rasp: 0.8, intake: 0.4, whine: 0.8, turbo: 0.6, bov: 0.4, crackle: 0.6 },
  },
  {
    id: 'sauber_c9', name: 'Sauber-Mercedes C9', year: 1987, cls: 'groupc', price: 420000,
    blurb: 'Silver arrow of the late eighties. A five-litre twin-turbo V8 and one of the slipperiest shapes in the field.',
    mass: 905, weightFront: 0.41, cogHeight: 0.33,
    engine: { layout: 'v8', disp: 5.0, idle: 1100, limiter: 7500, shiftUp: 7200, inertia: 0.1,
      curve: [[0, 320], [1500, 420], [3000, 620], [4000, 780], [5000, 820], [6000, 790], [7000, 735], [7500, 680]],
      turbo: { share: 0.5, lag: 0.45, spool: 2600, full: 4000 }, fric0: 20, fric1: 10 },
    gearbox: { ratios: [2.36, 1.68, 1.32, 1.09, 0.93], reverse: 3.0, final: 3.35, shiftTime: 0.16, type: 'manual', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 100, lock: 0.45 } },
    susp: { freqF: 2.9, freqR: 3.1, dampF: 0.56, dampR: 0.56, bump: 0.05, droop: 0.06, arbF: 40000, arbR: 30000, rcF: 0.04, rcR: 0.07 },
    steer: { lock: 22 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 0.98 },
    aero: { cd: 0.5, area: 1.85, clF: 0.85, clR: 1.25 },
    brakeG: 1.7, brakeBias: 0.58,
    audio: { pipe: 3.0, muffler: 3600, rasp: 0.65, intake: 0.4, whine: 0.7, turbo: 0.55, bov: 0.3, crackle: 0.5 },
  },
  {
    id: 'jaguar_xjr9', name: 'Jaguar XJR-9', year: 1988, cls: 'groupc', price: 410000,
    blurb: 'Seven litres of naturally aspirated V12 in a Kevlar tub. Instant response and a howl you hear across the circuit.',
    mass: 880, weightFront: 0.42, cogHeight: 0.33,
    engine: { layout: 'v12', disp: 7.0, idle: 1000, limiter: 7500, shiftUp: 7200, inertia: 0.12,
      curve: [[0, 380], [1500, 560], [3000, 690], [4500, 790], [5500, 820], [6500, 800], [7000, 770], [7500, 700]], fric0: 22, fric1: 11 },
    gearbox: { ratios: [2.35, 1.7, 1.33, 1.1, 0.94], reverse: 3.0, final: 3.3, shiftTime: 0.17, type: 'manual', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 90, lock: 0.4 } },
    susp: { freqF: 2.9, freqR: 3.1, dampF: 0.55, dampR: 0.55, bump: 0.05, droop: 0.06, arbF: 38000, arbR: 30000, rcF: 0.04, rcR: 0.07 },
    steer: { lock: 22 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 0.98 },
    aero: { cd: 0.52, area: 1.9, clF: 0.9, clR: 1.3 },
    brakeG: 1.7, brakeBias: 0.58,
    audio: { pipe: 2.8, muffler: 4400, rasp: 0.6, intake: 0.7, whine: 0.7, turbo: 0, bov: 0, crackle: 0.4 },
  },
  {
    id: 'mazda_787b', name: 'Mazda 787B', year: 1991, cls: 'groupc', price: 380000,
    blurb: 'Four rotors, no turbos and a lower weight limit than the piston cars. Screams past nine thousand.',
    mass: 830, weightFront: 0.43, cogHeight: 0.32,
    engine: { layout: 'rotary4', disp: 2.6, idle: 1800, limiter: 9500, shiftUp: 9200, inertia: 0.07,
      curve: [[0, 250], [2000, 350], [4000, 480], [5500, 570], [6500, 608], [7500, 600], [8500, 575], [9000, 553], [9600, 500]], fric0: 14, fric1: 8 },
    gearbox: { ratios: [2.5, 1.79, 1.4, 1.15, 0.97], reverse: 3.0, final: 3.55, shiftTime: 0.16, type: 'manual', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 80, lock: 0.4 } },
    susp: { freqF: 3.0, freqR: 3.2, dampF: 0.55, dampR: 0.55, bump: 0.05, droop: 0.06, arbF: 38000, arbR: 29000, rcF: 0.04, rcR: 0.07 },
    steer: { lock: 22 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 0.98 },
    aero: { cd: 0.55, area: 1.85, clF: 1.0, clR: 1.4 },
    brakeG: 1.75, brakeBias: 0.58,
    audio: { pipe: 2.0, muffler: 5000, rasp: 0.85, intake: 0.6, whine: 0.6, turbo: 0, bov: 0, crackle: 0.7 },
  },
  {
    id: 'nissan_r89c', name: 'Nissan R89C', year: 1989, cls: 'groupc', price: 400000,
    blurb: 'A Lola-built chassis around a 3.5 twin-turbo V8. The most power in the field, and the most lag.',
    mass: 900, weightFront: 0.41, cogHeight: 0.33,
    engine: { layout: 'v8', disp: 3.5, idle: 1200, limiter: 8000, shiftUp: 7700, inertia: 0.09,
      curve: [[0, 300], [2000, 420], [3500, 650], [4500, 790], [5500, 820], [6500, 800], [7600, 740], [8000, 690]],
      turbo: { share: 0.58, lag: 0.55, spool: 3200, full: 4600 }, fric0: 18, fric1: 9 },
    gearbox: { ratios: [2.38, 1.7, 1.33, 1.1, 0.94], reverse: 3.0, final: 3.3, shiftTime: 0.16, type: 'manual', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 100, lock: 0.45 } },
    susp: { freqF: 2.9, freqR: 3.1, dampF: 0.56, dampR: 0.56, bump: 0.05, droop: 0.06, arbF: 40000, arbR: 30000, rcF: 0.04, rcR: 0.07 },
    steer: { lock: 22 }, tyres: { balance: 0.012, type: 'slick', options: ['slick'], grip: 0.98 },
    aero: { cd: 0.55, area: 1.85, clF: 0.9, clR: 1.3 },
    brakeG: 1.7, brakeBias: 0.58,
    audio: { pipe: 2.8, muffler: 3800, rasp: 0.7, intake: 0.4, whine: 0.7, turbo: 0.65, bov: 0.5, crackle: 0.6 },
  },
  // ---- hypercars
  {
    id: 'mclaren_f1', name: 'McLaren F1', year: 1993, cls: 'hyper', price: 480000,
    blurb: 'Central driving seat, a gold-lined engine bay and a 6.1 V12. No turbos, no servo brakes, no traction control.',
    mass: 1200, weightFront: 0.42, cogHeight: 0.42,
    engine: { layout: 'v12', disp: 6.1, idle: 800, limiter: 7500, shiftUp: 7300, inertia: 0.13,
      curve: [[0, 300], [1000, 420], [2500, 520], [4000, 600], [5600, 651], [6500, 640], [7400, 600], [7600, 560]], fric0: 18, fric1: 9 },
    gearbox: { ratios: [3.23, 2.19, 1.71, 1.39, 1.16, 0.93], reverse: 2.9, final: 2.37, shiftTime: 0.22, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 40, lock: 0.3 } },
    susp: { freqF: 1.6, freqR: 1.75, dampF: 0.38, dampR: 0.38, bump: 0.08, droop: 0.1, arbF: 22000, arbR: 14000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 30 }, tyres: { balance: 0.005, type: 'sport', options: ['sport', 'road'], grip: 1.0 },
    aero: { cd: 0.32, area: 1.79, clF: 0.04, clR: 0.1 },
    brakeG: 1.2, brakeBias: 0.62,
    audio: { pipe: 2.6, muffler: 3800, rasp: 0.55, intake: 0.85, whine: 0.25, turbo: 0, bov: 0, crackle: 0.35 },
  },
  {
    id: 'laferrari', name: 'Ferrari LaFerrari', year: 2014, cls: 'hyper', price: 820000,
    blurb: 'A 9250 rpm V12 with an electric motor on the gearbox filling every gap in the torque curve.',
    mass: 1500, weightFront: 0.41, cogHeight: 0.38,
    engine: { layout: 'v12', disp: 6.3, idle: 1000, limiter: 9250, shiftUp: 9000, inertia: 0.1,
      curve: [[0, 500], [1000, 650], [2500, 820], [4000, 860], [5500, 900], [6750, 920], [8000, 840], [9000, 762], [9250, 720]], fric0: 20, fric1: 10 },
    gearbox: { ratios: [3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], reverse: 2.9, final: 4.44, shiftTime: 0.04, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 60, lock: 0.4 } },
    susp: { freqF: 1.8, freqR: 1.95, dampF: 0.42, dampR: 0.42, bump: 0.07, droop: 0.08, arbF: 26000, arbR: 18000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 30 }, tyres: { balance: 0.012, type: 'sport', options: ['sport', 'road'], grip: 1.06 },
    aero: { cd: 0.34, area: 1.9, clF: 0.12, clR: 0.22 },
    brakeG: 1.45, brakeBias: 0.6,
    audio: { pipe: 2.2, muffler: 4600, rasp: 0.7, intake: 0.8, whine: 0.35, turbo: 0, bov: 0, crackle: 0.5, electric: 0.6 },
  },
  {
    id: 'porsche_918', name: 'Porsche 918 Spyder', year: 2015, cls: 'hyper', price: 760000,
    blurb: 'A race-derived flat-plane V8 and a motor on each axle. The front motor gives it drive at all four corners.',
    mass: 1675, weightFront: 0.43, cogHeight: 0.38,
    engine: { layout: 'v8flat', disp: 4.6, idle: 1000, limiter: 9150, shiftUp: 8900, inertia: 0.08,
      curve: [[0, 600], [1000, 700], [2500, 720], [4000, 740], [5500, 720], [6600, 700], [7500, 670], [8700, 600], [9150, 540]], fric0: 18, fric1: 9 },
    gearbox: { ratios: [3.91, 2.29, 1.65, 1.3, 1.08, 0.88, 0.75], reverse: 3.4, final: 3.33, shiftTime: 0.04, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 60, lock: 0.4 } },
    hybrid: { torque: 1800, kw: 95, minSpeed: 0, maxSpeed: 73 },
    susp: { freqF: 1.85, freqR: 2.0, dampF: 0.42, dampR: 0.42, bump: 0.07, droop: 0.08, arbF: 26000, arbR: 18000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 30 }, tyres: { balance: 0.005, type: 'sport', options: ['sport', 'road'], grip: 1.06 },
    aero: { cd: 0.35, area: 1.95, clF: 0.1, clR: 0.2 },
    brakeG: 1.45, brakeBias: 0.6,
    audio: { pipe: 2.0, muffler: 5200, rasp: 0.8, intake: 0.6, whine: 0.3, turbo: 0, bov: 0, crackle: 0.5, electric: 0.8 },
  },
  {
    id: 'mclaren_p1', name: 'McLaren P1', year: 2014, cls: 'hyper', price: 790000,
    blurb: 'Twin-turbo V8 with electric torque fill, an active rear wing and six hundred kilos of downforce in race mode.',
    mass: 1490, weightFront: 0.42, cogHeight: 0.37,
    engine: { layout: 'v8flat', disp: 3.8, idle: 900, limiter: 8300, shiftUp: 8000, inertia: 0.09,
      curve: [[0, 500], [1000, 650], [2500, 820], [4000, 900], [5500, 900], [6500, 890], [7300, 860], [7900, 780], [8300, 700]],
      turbo: { share: 0.35, lag: 0.25, spool: 2500, full: 3800 }, fric0: 18, fric1: 9 },
    gearbox: { ratios: [3.2, 2.32, 1.82, 1.48, 1.22, 1.02, 0.86], reverse: 2.9, final: 3.31, shiftTime: 0.04, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 60, lock: 0.4 } },
    susp: { freqF: 2.1, freqR: 2.2, dampF: 0.45, dampR: 0.45, bump: 0.06, droop: 0.07, arbF: 28000, arbR: 20000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 30 }, tyres: { balance: 0.012, type: 'sport', options: ['sport', 'road'], grip: 1.08 },
    aero: { cd: 0.4, area: 1.9, clF: 0.38, clR: 0.62 },
    brakeG: 1.55, brakeBias: 0.6,
    audio: { pipe: 2.4, muffler: 4400, rasp: 0.7, intake: 0.5, whine: 0.35, turbo: 0.6, bov: 0.5, crackle: 0.6, electric: 0.6 },
  },
  {
    id: 'jesko', name: 'Koenigsegg Jesko', year: 2020, cls: 'hyper', price: 1250000,
    blurb: 'Sixteen hundred horsepower on E85 from a flat-plane twin-turbo V8, through a nine-speed multi-clutch gearbox.',
    mass: 1420, weightFront: 0.4, cogHeight: 0.36,
    engine: { layout: 'v8flat', disp: 5.0, idle: 900, limiter: 8500, shiftUp: 8200, inertia: 0.08,
      curve: [[0, 600], [1000, 800], [2500, 1150], [3500, 1350], [5100, 1500], [6000, 1490], [7000, 1470], [7800, 1460], [8500, 1300]],
      turbo: { share: 0.4, lag: 0.25, spool: 2800, full: 4000 }, fric0: 22, fric1: 11 },
    gearbox: { ratios: [3.5, 2.6, 2.05, 1.68, 1.4, 1.19, 1.03, 0.9, 0.8], reverse: 3.2, final: 3.0, shiftTime: 0.03, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 80, lock: 0.45 } },
    susp: { freqF: 2.3, freqR: 2.4, dampF: 0.46, dampR: 0.46, bump: 0.06, droop: 0.07, arbF: 30000, arbR: 22000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 28 }, tyres: { balance: 0.012, type: 'sport', options: ['sport', 'road'], grip: 1.1 },
    aero: { cd: 0.5, area: 1.95, clF: 0.55, clR: 0.89 },
    brakeG: 1.6, brakeBias: 0.6,
    audio: { pipe: 2.8, muffler: 4200, rasp: 0.8, intake: 0.5, whine: 0.4, turbo: 0.7, bov: 0.4, crackle: 0.7 },
  },
  {
    id: 'chiron_ss', name: 'Bugatti Chiron Super Sport', year: 2022, cls: 'hyper', price: 1400000,
    blurb: 'An eight-litre W16 with four turbochargers and all-wheel drive. Two tonnes, and still the fastest in a straight line.',
    mass: 1995, weightFront: 0.43, cogHeight: 0.43,
    engine: { layout: 'w16', disp: 8.0, idle: 750, limiter: 7100, shiftUp: 6900, inertia: 0.22,
      curve: [[0, 700], [1000, 900], [2000, 1450], [2250, 1600], [4000, 1600], [6000, 1600], [7000, 1600], [7100, 1580], [7400, 1400]],
      turbo: { share: 0.45, lag: 0.4, spool: 1800, full: 2600 }, fric0: 30, fric1: 14 },
    gearbox: { ratios: [3.53, 2.27, 1.71, 1.31, 1.03, 0.84, 0.68], reverse: 3.2, final: 3.2, shiftTime: 0.05, type: 'dct' },
    drive: 'AWD', diffs: { split: 0.4, center: { type: 'lsd', preload: 100, lock: 0.5 }, front: { type: 'open' }, rear: { type: 'lsd', preload: 80, lock: 0.45 } },
    susp: { freqF: 1.7, freqR: 1.85, dampF: 0.42, dampR: 0.42, bump: 0.07, droop: 0.08, arbF: 30000, arbR: 22000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 30 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.04 },
    aero: { cd: 0.35, area: 2.07, clF: 0.06, clR: 0.14 },
    brakeG: 1.45, brakeBias: 0.6,
    audio: { pipe: 3.2, muffler: 2600, rasp: 0.4, intake: 0.5, whine: 0.4, turbo: 0.9, bov: 0.8, crackle: 0.2 },
  },
  {
    id: 'valkyrie', name: 'Aston Martin Valkyrie Spider', year: 2022, cls: 'hyper', price: 1500000,
    blurb: 'A Cosworth V12 that revs past eleven thousand, a hybrid boost and a floor shaped like a race car.',
    mass: 1300, weightFront: 0.42, cogHeight: 0.32,
    engine: { layout: 'v12', disp: 6.5, idle: 1200, limiter: 11100, shiftUp: 10900, inertia: 0.07,
      curve: [[0, 450], [1500, 600], [3000, 700], [5000, 790], [7000, 860], [8500, 850], [9500, 800], [10500, 750], [11100, 690]], fric0: 20, fric1: 10 },
    gearbox: { ratios: [3.0, 2.24, 1.79, 1.48, 1.26, 1.09, 0.96], reverse: 3.0, final: 3.5, shiftTime: 0.06, type: 'sequential' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 80, lock: 0.45 } },
    susp: { freqF: 2.8, freqR: 3.0, dampF: 0.5, dampR: 0.5, bump: 0.05, droop: 0.06, arbF: 36000, arbR: 28000, rcF: 0.04, rcR: 0.08 },
    steer: { lock: 24 }, tyres: { balance: 0.012, type: 'sport', options: ['sport', 'road'], grip: 1.12 },
    aero: { cd: 0.6, area: 1.85, clF: 0.85, clR: 1.33 },
    brakeG: 1.75, brakeBias: 0.58,
    audio: { pipe: 1.8, muffler: 6000, rasp: 0.85, intake: 0.9, whine: 0.6, turbo: 0, bov: 0, crackle: 0.5, electric: 0.5 },
  },
  {
    id: 'civic_ek9', name: 'Honda Civic Type R', year: 2000, cls: 'sports', price: 24000,
    blurb: 'A 1.6 that makes 185 hp without a turbo, all of it near 8,000 rpm. Seam-welded shell and a helical front diff.',
    mass: 1070, weightFront: 0.62, cogHeight: 0.49,
    engine: { layout: 'i4', disp: 1.6, idle: 850, limiter: 8600, shiftUp: 8350, inertia: 0.09,
      curve: [[0, 70], [850, 95], [2500, 132], [4500, 142], [5800, 148], [7500, 160], [8200, 158], [8600, 142]], fric0: 9, fric1: 5 },
    gearbox: { ratios: [3.23, 2.105, 1.458, 1.107, 0.848], reverse: 3.0, final: 4.4, shiftTime: 0.2, type: 'manual' },
    drive: 'FWD', diffs: { front: { type: 'lsd', preload: 25, lock: 0.3 } },
    susp: { freqF: 2.1, freqR: 2.3, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.1, arbF: 12000, arbR: 16000, rcF: 0.08, rcR: 0.12 },
    steer: { lock: 34 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.0 },
    aero: { cd: 0.34, area: 1.88, clF: 0.02, clR: 0.06 },
    brakeG: 1.25, brakeBias: 0.66,
    audio: { pipe: 2.3, muffler: 3000, rasp: 0.65, intake: 0.8, whine: 0.25, turbo: 0, bov: 0, crackle: 0.35 },
  },
  {
    id: 'focus_rs', name: 'Ford Focus RS', year: 2009, cls: 'sports', price: 44000,
    blurb: 'Three hundred horsepower through the front wheels, a five-cylinder turbo and a front axle built to cope with it.',
    mass: 1467, weightFront: 0.61, cogHeight: 0.5,
    engine: { layout: 'i5', disp: 2.5, idle: 800, limiter: 7000, shiftUp: 6600, inertia: 0.16,
      curve: [[0, 160], [800, 210], [1600, 340], [2300, 440], [4500, 440], [5500, 390], [6500, 333], [7000, 280]], turbo: { share: 0.5, lag: 0.35, spool: 1800, full: 2600, als: false }, fric0: 14, fric1: 7 },
    gearbox: { ratios: [3.385, 2.05, 1.433, 1.088, 0.868, 0.7], reverse: 3.2, final: 4.06, shiftTime: 0.22, type: 'manual' },
    drive: 'FWD', diffs: { front: { type: 'lsd', preload: 45, lock: 0.35 } },
    susp: { freqF: 2, freqR: 2.2, dampF: 0.42, dampR: 0.42, bump: 0.09, droop: 0.1, arbF: 20000, arbR: 18000, rcF: 0.08, rcR: 0.12 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.02 },
    aero: { cd: 0.37, area: 2.2, clF: 0.05, clR: 0.12 },
    brakeG: 1.25, brakeBias: 0.65,
    audio: { pipe: 2.6, muffler: 2600, rasp: 0.55, intake: 0.4, whine: 0.2, turbo: 0.6, bov: 0.7, crackle: 0.5 },
  },
  {
    id: 's14', name: 'Nissan 200SX', year: 1997, cls: 'sports', price: 27000,
    blurb: 'Front engine, rear drive, a tough 2.0 turbo and room to grow. A strong base for upgrades.',
    mass: 1270, weightFront: 0.55, cogHeight: 0.48,
    engine: { layout: 'i4', disp: 2.0, idle: 850, limiter: 7500, shiftUp: 7100, inertia: 0.13,
      curve: [[0, 110], [850, 140], [2200, 200], [3500, 258], [4800, 265], [5800, 240], [6400, 224], [7500, 170]], turbo: { share: 0.45, lag: 0.45, spool: 2400, full: 3500, als: false }, fric0: 12, fric1: 7 },
    gearbox: { ratios: [3.321, 1.902, 1.308, 1.0, 0.759], reverse: 3.4, final: 3.692, shiftTime: 0.23, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 30, lock: 0.3 } },
    susp: { freqF: 1.8, freqR: 1.9, dampF: 0.38, dampR: 0.38, bump: 0.09, droop: 0.11, arbF: 15000, arbR: 9000, rcF: 0.07, rcR: 0.11 },
    steer: { lock: 36 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 0.98 },
    aero: { cd: 0.34, area: 1.9, clF: 0, clR: 0.03 },
    brakeG: 1.2, brakeBias: 0.63,
    audio: { pipe: 2.6, muffler: 2700, rasp: 0.5, intake: 0.4, whine: 0.2, turbo: 0.55, bov: 0.7, crackle: 0.4 },
  },
  {
    id: 'elise_s', name: 'Lotus Elise 111R', year: 2004, cls: 'sports', price: 42000,
    blurb: '860 kg, a bonded aluminium tub and a 1.8 that revs past 8,000. Feels every line in the road.',
    mass: 860, weightFront: 0.39, cogHeight: 0.44,
    engine: { layout: 'i4', disp: 1.8, idle: 850, limiter: 8500, shiftUp: 8200, inertia: 0.09,
      curve: [[0, 80], [850, 110], [2500, 148], [4000, 160], [6000, 174], [6800, 181], [7800, 173], [8500, 150]], fric0: 9, fric1: 5 },
    gearbox: { ratios: [3.116, 2.05, 1.481, 1.166, 0.916, 0.815], reverse: 3.25, final: 4.529, shiftTime: 0.2, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'open' } },
    susp: { freqF: 2, freqR: 2.2, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.1, arbF: 9000, arbR: 4000, rcF: 0.04, rcR: 0.08 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.05 },
    aero: { cd: 0.4, area: 1.6, clF: 0.04, clR: 0.12 },
    brakeG: 1.3, brakeBias: 0.58,
    audio: { pipe: 2.2, muffler: 3200, rasp: 0.6, intake: 0.9, whine: 0.3, turbo: 0, bov: 0, crackle: 0.35 },
  },
  {
    id: 'clio_v6', name: 'Renault Clio V6', year: 2003, cls: 'sports', price: 46000,
    blurb: 'A supermini with a three-litre V6 where the back seats were. Short, wide and quick to turn.',
    mass: 1400, weightFront: 0.39, cogHeight: 0.49,
    engine: { layout: 'v6', disp: 3.0, idle: 850, limiter: 7300, shiftUp: 7050, inertia: 0.14,
      curve: [[0, 140], [850, 190], [2000, 245], [3500, 285], [4650, 300], [6000, 280], [7150, 254], [7300, 235]], fric0: 13, fric1: 7 },
    gearbox: { ratios: [3.55, 2.27, 1.73, 1.38, 1.1, 0.89], reverse: 3.4, final: 3.87, shiftTime: 0.22, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'open' } },
    susp: { freqF: 1.95, freqR: 2.1, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.1, arbF: 19000, arbR: 14000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.0 },
    aero: { cd: 0.37, area: 2.0, clF: 0.02, clR: 0.08 },
    brakeG: 1.25, brakeBias: 0.6,
    audio: { pipe: 2.6, muffler: 3000, rasp: 0.55, intake: 0.75, whine: 0.25, turbo: 0, bov: 0, crackle: 0.35 },
  },
  {
    id: 'm3_e46', name: 'BMW M3', year: 2005, cls: 'sports', price: 56000,
    blurb: 'A 3.2 straight six with individual throttles and an 8,000 rpm limit. Balanced, honest and fast.',
    mass: 1495, weightFront: 0.505, cogHeight: 0.47,
    engine: { layout: 'i6', disp: 3.2, idle: 850, limiter: 8000, shiftUp: 7850, inertia: 0.14,
      curve: [[0, 160], [850, 215], [2000, 290], [3500, 335], [4900, 365], [6500, 340], [7900, 309], [8100, 285]], fric0: 15, fric1: 8 },
    gearbox: { ratios: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83], reverse: 3.75, final: 3.62, shiftTime: 0.2, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 35, lock: 0.4 } },
    susp: { freqF: 1.95, freqR: 2.1, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.1, arbF: 22000, arbR: 13000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.02 },
    aero: { cd: 0.33, area: 2.05, clF: 0.02, clR: 0.08 },
    brakeG: 1.28, brakeBias: 0.61,
    audio: { pipe: 2.6, muffler: 3300, rasp: 0.75, intake: 0.8, whine: 0.2, turbo: 0, bov: 0, crackle: 0.35 },
  },
  {
    id: 'supra', name: 'Toyota Supra RZ', year: 1994, cls: 'sports', price: 68000,
    blurb: 'A cast-iron twin-turbo straight six known for how much boost it will take. Heavy, stable and very quick once rolling.',
    mass: 1510, weightFront: 0.53, cogHeight: 0.47,
    engine: { layout: 'i6', disp: 3.0, idle: 750, limiter: 7200, shiftUp: 6700, inertia: 0.17,
      curve: [[0, 150], [750, 200], [2000, 300], [3000, 390], [3800, 451], [4800, 440], [5600, 392], [6500, 320], [7200, 255]], turbo: { share: 0.45, lag: 0.45, spool: 2200, full: 3600, als: false }, fric0: 15, fric1: 8 },
    gearbox: { ratios: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], reverse: 3.28, final: 3.266, shiftTime: 0.24, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 35, lock: 0.35 } },
    susp: { freqF: 1.85, freqR: 1.95, dampF: 0.4, dampR: 0.4, bump: 0.08, droop: 0.1, arbF: 20000, arbR: 11000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 34 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.0 },
    aero: { cd: 0.33, area: 1.98, clF: 0.02, clR: 0.08 },
    brakeG: 1.25, brakeBias: 0.62,
    audio: { pipe: 2.9, muffler: 2700, rasp: 0.45, intake: 0.4, whine: 0.2, turbo: 0.7, bov: 0.8, crackle: 0.4 },
  },
  {
    id: 'r34', name: 'Nissan Skyline GT-R', year: 2002, cls: 'sports', price: 88000,
    blurb: 'Twin turbos, rear-biased four-wheel drive and a six-speed Getrag. Strong drive out of slow corners.',
    mass: 1560, weightFront: 0.56, cogHeight: 0.48,
    engine: { layout: 'i6', disp: 2.6, idle: 900, limiter: 8000, shiftUp: 7500, inertia: 0.14,
      curve: [[0, 130], [900, 180], [2200, 280], [3200, 360], [4400, 400], [5600, 385], [6800, 330], [7500, 280], [8000, 235]], turbo: { share: 0.47, lag: 0.45, spool: 2600, full: 3900, als: false }, fric0: 15, fric1: 8 },
    gearbox: { ratios: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], reverse: 3.28, final: 3.545, shiftTime: 0.22, type: 'manual' },
    drive: 'AWD', diffs: { split: 0.25, center: { type: 'lsd', preload: 50, lock: 0.35 }, front: { type: 'open' }, rear: { type: 'lsd', preload: 45, lock: 0.45 } },
    susp: { freqF: 1.95, freqR: 2.05, dampF: 0.43, dampR: 0.43, bump: 0.08, droop: 0.1, arbF: 21000, arbR: 14000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.03 },
    aero: { cd: 0.34, area: 2.08, clF: 0.06, clR: 0.16 },
    brakeG: 1.3, brakeBias: 0.61,
    audio: { pipe: 2.8, muffler: 2900, rasp: 0.6, intake: 0.45, whine: 0.35, turbo: 0.7, bov: 0.8, crackle: 0.5 },
  },
  {
    id: 'datsun_240z', name: 'Datsun 240Z', year: 1972, cls: 'classic', price: 36000,
    blurb: 'A light coupe with a 2.4 straight six and independent suspension all round. Light, simple and easy to place.',
    mass: 1040, weightFront: 0.52, cogHeight: 0.47,
    engine: { layout: 'i6', disp: 2.4, idle: 800, limiter: 7000, shiftUp: 6600, inertia: 0.15,
      curve: [[0, 90], [800, 130], [2000, 172], [3500, 192], [4400, 198], [5600, 184], [6400, 152], [7000, 125]], fric0: 12, fric1: 7 },
    gearbox: { ratios: [3.321, 2.077, 1.308, 1.0, 0.864], reverse: 3.4, final: 3.7, shiftTime: 0.26, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'open' } },
    susp: { freqF: 1.6, freqR: 1.7, dampF: 0.36, dampR: 0.36, bump: 0.09, droop: 0.11, arbF: 8000, arbR: 4000, rcF: 0.07, rcR: 0.11 },
    steer: { lock: 33 }, tyres: { type: 'vintage', options: ['vintage', 'road'], grip: 1.06 },
    aero: { cd: 0.44, area: 1.72, clF: -0.1, clR: -0.06 },
    brakeG: 1.1, brakeBias: 0.63,
    audio: { pipe: 2.4, muffler: 2700, rasp: 0.6, intake: 0.75, whine: 0.25, turbo: 0, bov: 0, crackle: 0.45 },
  },
  {
    id: 'boss_302', name: 'Ford Mustang Boss 302', year: 1969, cls: 'classic', price: 88000,
    blurb: 'Built for Trans-Am racing: a high-revving small-block V8, close ratios and not much front grip.',
    mass: 1465, weightFront: 0.56, cogHeight: 0.5,
    engine: { layout: 'v8', disp: 4.9, idle: 750, limiter: 6500, shiftUp: 6200, inertia: 0.2,
      curve: [[0, 200], [750, 280], [2000, 350], [3500, 385], [4300, 393], [5300, 372], [5800, 355], [6500, 300]], fric0: 19, fric1: 10 },
    gearbox: { ratios: [2.78, 1.93, 1.36, 1.0], reverse: 2.78, final: 3.5, shiftTime: 0.3, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 35, lock: 0.35 } },
    susp: { freqF: 1.6, freqR: 1.7, dampF: 0.35, dampR: 0.35, bump: 0.09, droop: 0.11, arbF: 17000, arbR: 6000, rcF: 0.08, rcR: 0.16 },
    steer: { lock: 32 }, tyres: { type: 'vintage', options: ['vintage', 'road'], grip: 1.06 },
    aero: { cd: 0.48, area: 2.05, clF: -0.12, clR: -0.08 },
    brakeG: 1.05, brakeBias: 0.64,
    audio: { pipe: 3, muffler: 2500, rasp: 0.7, intake: 0.55, whine: 0.2, turbo: 0, bov: 0, crackle: 0.7 },
  },
  {
    id: 'e_type', name: 'Jaguar E-Type', year: 1963, cls: 'classic', price: 135000,
    blurb: 'Three carburettors, twin cams, disc brakes and independent rear suspension, from the makers of the D-Type.',
    mass: 1240, weightFront: 0.5, cogHeight: 0.46,
    engine: { layout: 'i6', disp: 4.2, idle: 700, limiter: 5900, shiftUp: 5500, inertia: 0.2,
      curve: [[0, 200], [700, 280], [1800, 350], [3000, 375], [4000, 384], [5000, 360], [5400, 345], [5900, 295]], fric0: 17, fric1: 9 },
    gearbox: { ratios: [2.93, 1.91, 1.39, 1.0], reverse: 2.93, final: 3.07, shiftTime: 0.3, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 25, lock: 0.25 } },
    susp: { freqF: 1.55, freqR: 1.65, dampF: 0.35, dampR: 0.35, bump: 0.09, droop: 0.11, arbF: 11000, arbR: 5000, rcF: 0.06, rcR: 0.1 },
    steer: { lock: 32 }, tyres: { type: 'vintage', options: ['vintage', 'road'], grip: 1.06 },
    aero: { cd: 0.4, area: 1.62, clF: -0.12, clR: -0.08 },
    brakeG: 1.1, brakeBias: 0.6,
    audio: { pipe: 2.9, muffler: 2500, rasp: 0.55, intake: 0.65, whine: 0.2, turbo: 0, bov: 0, crackle: 0.4 },
  },
  {
    id: 'delta_evo', name: 'Lancia Delta HF Integrale', year: 1994, cls: 'rally', price: 64000,
    blurb: 'Six world titles in a row came from this shape. Boxy, short, four-wheel drive and full of turbo torque.',
    mass: 1340, weightFront: 0.58, cogHeight: 0.49,
    engine: { layout: 'i4', disp: 2.0, idle: 850, limiter: 7000, shiftUp: 6500, inertia: 0.14,
      curve: [[0, 120], [850, 160], [1800, 260], [2500, 314], [4000, 312], [5000, 290], [5750, 267], [7000, 195]], turbo: { share: 0.5, lag: 0.45, spool: 2000, full: 2900, als: false }, fric0: 13, fric1: 7 },
    gearbox: { ratios: [3.5, 2.176, 1.523, 1.156, 0.916], reverse: 3.4, final: 3.42, shiftTime: 0.23, type: 'manual' },
    drive: 'AWD', diffs: { split: 0.47, center: { type: 'lsd', preload: 40, lock: 0.3 }, front: { type: 'open' }, rear: { type: 'lsd', preload: 35, lock: 0.45 } },
    susp: { freqF: 1.85, freqR: 1.95, dampF: 0.42, dampR: 0.42, bump: 0.1, droop: 0.12, arbF: 17000, arbR: 12000, rcF: 0.1, rcR: 0.12 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'gravel'], grip: 1.0 },
    aero: { cd: 0.41, area: 2.0, clF: 0.02, clR: 0.06 },
    brakeG: 1.25, brakeBias: 0.62,
    audio: { pipe: 2.5, muffler: 2600, rasp: 0.6, intake: 0.45, whine: 0.35, turbo: 0.7, bov: 0.8, crackle: 0.6 },
  },
  {
    id: 'evo6', name: 'Mitsubishi Lancer Evolution VI', year: 1999, cls: 'rally', price: 58000,
    blurb: 'The Tommi Makinen edition: titanium turbine, quicker steering and a rear diff that steers the car.',
    mass: 1360, weightFront: 0.6, cogHeight: 0.48,
    engine: { layout: 'i4', disp: 2.0, idle: 850, limiter: 7800, shiftUp: 7300, inertia: 0.13,
      curve: [[0, 120], [850, 160], [2000, 280], [2750, 373], [4500, 360], [5800, 325], [6500, 303], [7200, 255], [7800, 210]], turbo: { share: 0.5, lag: 0.35, spool: 2100, full: 2900, als: false }, fric0: 13, fric1: 7 },
    gearbox: { ratios: [2.785, 1.95, 1.407, 1.031, 0.761], reverse: 3.4, final: 4.529, shiftTime: 0.22, type: 'manual' },
    drive: 'AWD', diffs: { split: 0.5, center: { type: 'lsd', preload: 45, lock: 0.32 }, front: { type: 'lsd', preload: 20, lock: 0.2 }, rear: { type: 'lsd', preload: 40, lock: 0.5 } },
    susp: { freqF: 1.95, freqR: 2.05, dampF: 0.43, dampR: 0.43, bump: 0.1, droop: 0.12, arbF: 17000, arbR: 14000, rcF: 0.09, rcR: 0.12 },
    steer: { lock: 33 }, tyres: { type: 'sport', options: ['sport', 'gravel'], grip: 1.02 },
    aero: { cd: 0.37, area: 2.05, clF: 0.05, clR: 0.14 },
    brakeG: 1.3, brakeBias: 0.61,
    audio: { pipe: 2.5, muffler: 2800, rasp: 0.6, intake: 0.4, whine: 0.25, turbo: 0.75, bov: 0.9, crackle: 0.6 },
  },
  {
    id: 'xsara_wrc', name: 'Citroen Xsara WRC', year: 2005, cls: 'rally', price: 260000,
    blurb: 'The car that carried one driver to a run of world titles. A two-litre turbo with 570 Nm and three active differentials.',
    mass: 1230, weightFront: 0.55, cogHeight: 0.47,
    works: true, hydroHandbrake: true,
    engine: { layout: 'i4', disp: 2.0, idle: 1100, limiter: 7500, shiftUp: 7100, inertia: 0.1,
      curve: [[0, 180], [1100, 280], [2000, 440], [2750, 570], [3800, 540], [4800, 465], [5500, 408], [6500, 325], [7500, 250]], turbo: { share: 0.55, lag: 0.24, spool: 2000, full: 2900, als: true }, fric0: 14, fric1: 6 },
    gearbox: { ratios: [3.05, 2.22, 1.76, 1.44, 1.2, 1.0], reverse: 3.0, final: 4.35, shiftTime: 0.065, type: 'sequential', straightCut: true },
    drive: 'AWD', diffs: { split: 0.5, center: { type: 'lsd', preload: 90, lock: 0.35 }, front: { type: 'lsd', preload: 60, lock: 0.35 }, rear: { type: 'lsd', preload: 90, lock: 0.5 } },
    susp: { freqF: 1.9, freqR: 2, dampF: 0.48, dampR: 0.48, bump: 0.13, droop: 0.15, arbF: 16000, arbR: 12000, rcF: 0.12, rcR: 0.14 },
    steer: { lock: 32 }, tyres: { type: 'gravel', options: ['gravel', 'sport'], grip: 1.04 },
    aero: { cd: 0.39, area: 2.0, clF: 0.22, clR: 0.4 },
    brakeG: 1.5, brakeBias: 0.6,
    audio: { pipe: 2.6, muffler: 3400, rasp: 0.65, intake: 0.45, whine: 0.85, turbo: 0.55, bov: 0, crackle: 1 },
  },
  {
    id: 'nsx_r', name: 'Honda NSX Type R', year: 1992, cls: 'super', price: 92000,
    blurb: 'Aluminium body, a V6 behind the seats and 120 kg taken out for the R. Set up with help from a Formula One champion.',
    mass: 1230, weightFront: 0.42, cogHeight: 0.43,
    engine: { layout: 'v6', disp: 3.0, idle: 800, limiter: 8100, shiftUp: 7900, inertia: 0.11,
      curve: [[0, 130], [800, 180], [2000, 238], [3500, 268], [5400, 294], [6500, 285], [7300, 274], [8100, 240]], fric0: 13, fric1: 7 },
    gearbox: { ratios: [3.071, 1.727, 1.23, 0.967, 0.771], reverse: 3.19, final: 4.235, shiftTime: 0.2, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 35, lock: 0.35 } },
    susp: { freqF: 2.05, freqR: 2.2, dampF: 0.43, dampR: 0.43, bump: 0.08, droop: 0.1, arbF: 18000, arbR: 10000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.03 },
    aero: { cd: 0.32, area: 1.78, clF: 0.02, clR: 0.08 },
    brakeG: 1.3, brakeBias: 0.6,
    audio: { pipe: 2.5, muffler: 3500, rasp: 0.6, intake: 0.85, whine: 0.25, turbo: 0, bov: 0, crackle: 0.3 },
  },
  {
    id: 'viper_gts', name: 'Dodge Viper GTS', year: 1996, cls: 'super', price: 98000,
    blurb: 'Eight litres, ten cylinders and no driver aids. The gearing is so tall that sixth is for motorways.',
    mass: 1530, weightFront: 0.49, cogHeight: 0.46,
    engine: { layout: 'v10odd', disp: 8.0, idle: 700, limiter: 6000, shiftUp: 5800, inertia: 0.26,
      curve: [[0, 350], [700, 480], [1500, 580], [2500, 630], [3700, 664], [4600, 645], [5200, 617], [6000, 520]], fric0: 24, fric1: 12 },
    gearbox: { ratios: [2.66, 1.78, 1.3, 1.0, 0.74, 0.5], reverse: 2.9, final: 3.07, shiftTime: 0.26, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 40, lock: 0.35 } },
    susp: { freqF: 1.85, freqR: 1.95, dampF: 0.4, dampR: 0.4, bump: 0.08, droop: 0.1, arbF: 22000, arbR: 12000, rcF: 0.05, rcR: 0.1 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.05 },
    aero: { cd: 0.35, area: 1.95, clF: 0.0, clR: 0.06 },
    brakeG: 1.22, brakeBias: 0.6,
    audio: { pipe: 3.1, muffler: 2600, rasp: 0.6, intake: 0.5, whine: 0.2, turbo: 0, bov: 0, crackle: 0.5 },
  },
  {
    id: 'f355', name: 'Ferrari F355 Berlinetta', year: 1994, cls: 'super', price: 120000,
    blurb: 'Five valves per cylinder, a flat-plane V8 and 8,500 rpm. Light steering and a mid-engined balance.',
    mass: 1440, weightFront: 0.42, cogHeight: 0.44,
    engine: { layout: 'v8flat', disp: 3.5, idle: 950, limiter: 8700, shiftUp: 8450, inertia: 0.1,
      curve: [[0, 150], [950, 210], [2500, 300], [4000, 335], [6000, 363], [7200, 352], [8250, 324], [8700, 295]], fric0: 15, fric1: 8 },
    gearbox: { ratios: [3.07, 2.16, 1.61, 1.27, 1.03, 0.84], reverse: 2.9, final: 4.1, shiftTime: 0.21, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 35, lock: 0.35 } },
    susp: { freqF: 1.9, freqR: 2.05, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.1, arbF: 20000, arbR: 12000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.03 },
    aero: { cd: 0.33, area: 1.9, clF: 0.06, clR: 0.12 },
    brakeG: 1.28, brakeBias: 0.59,
    audio: { pipe: 2.3, muffler: 3900, rasp: 0.7, intake: 0.85, whine: 0.2, turbo: 0, bov: 0, crackle: 0.4 },
  },
  {
    id: 'amg_gtr', name: 'Mercedes-AMG GT R', year: 2017, cls: 'super', price: 190000,
    blurb: 'A twin-turbo V8 pushed back behind the front axle, a carbon torque tube and a fixed rear wing.',
    mass: 1630, weightFront: 0.47, cogHeight: 0.44,
    engine: { layout: 'v8', disp: 4.0, idle: 700, limiter: 7200, shiftUp: 6900, inertia: 0.13,
      curve: [[0, 300], [700, 420], [1400, 600], [1900, 700], [5500, 700], [6250, 667], [7000, 560], [7200, 500]], turbo: { share: 0.45, lag: 0.22, spool: 1500, full: 2200, als: false }, fric0: 18, fric1: 9 },
    gearbox: { ratios: [3.4, 2.19, 1.63, 1.29, 1.03, 0.84, 0.63], reverse: 3.0, final: 3.67, shiftTime: 0.05, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 60, lock: 0.45 } },
    susp: { freqF: 2.1, freqR: 2.2, dampF: 0.45, dampR: 0.45, bump: 0.07, droop: 0.09, arbF: 27000, arbR: 18000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.1 },
    aero: { cd: 0.37, area: 2.1, clF: 0.25, clR: 0.45 },
    brakeG: 1.35, brakeBias: 0.6,
    audio: { pipe: 3, muffler: 3000, rasp: 0.7, intake: 0.3, whine: 0.2, turbo: 0.35, bov: 0.3, crackle: 0.85 },
  },
  {
    id: 'gt2_993', name: 'Porsche 911 GT2', year: 1995, cls: 'super', price: 210000,
    blurb: 'The last air-cooled turbo flagship with rear drive only. Bolted-on arches, huge traction and a temper mid-corner.',
    mass: 1295, weightFront: 0.38, cogHeight: 0.46,
    engine: { layout: 'flat6', disp: 3.6, idle: 850, limiter: 7000, shiftUp: 6700, inertia: 0.14,
      curve: [[0, 180], [850, 250], [2200, 400], [3200, 500], [4500, 540], [5300, 530], [5750, 532], [6500, 455], [7000, 390]], turbo: { share: 0.45, lag: 0.45, spool: 2500, full: 3700, als: false }, fric0: 16, fric1: 8 },
    gearbox: { ratios: [3.818, 2.15, 1.56, 1.242, 1.024, 0.82], reverse: 3.4, final: 3.444, shiftTime: 0.22, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 45, lock: 0.45 } },
    susp: { freqF: 2, freqR: 2.2, dampF: 0.43, dampR: 0.43, bump: 0.08, droop: 0.09, arbF: 20000, arbR: 16000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.08 },
    aero: { cd: 0.34, area: 1.95, clF: 0.08, clR: 0.3 },
    brakeG: 1.35, brakeBias: 0.56,
    audio: { pipe: 2.6, muffler: 2800, rasp: 0.55, intake: 0.35, whine: 0.3, turbo: 0.65, bov: 0.7, crackle: 0.6 },
  },
  {
    id: 'gt3_992', name: 'Porsche 911 GT3', year: 2022, cls: 'super', price: 215000,
    blurb: 'A naturally aspirated flat six that runs to 9,000 rpm, double-wishbone front suspension and a swan-neck wing.',
    mass: 1435, weightFront: 0.4, cogHeight: 0.44,
    engine: { layout: 'flat6', disp: 4.0, idle: 900, limiter: 9000, shiftUp: 8750, inertia: 0.09,
      curve: [[0, 220], [900, 290], [2500, 390], [4000, 430], [6100, 470], [7500, 455], [8400, 427], [9000, 385]], fric0: 16, fric1: 8 },
    gearbox: { ratios: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84], reverse: 3.42, final: 4.23, shiftTime: 0.045, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 55, lock: 0.45 } },
    susp: { freqF: 2.2, freqR: 2.35, dampF: 0.46, dampR: 0.46, bump: 0.07, droop: 0.09, arbF: 27000, arbR: 21000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 32 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.13 },
    aero: { cd: 0.36, area: 2.04, clF: 0.32, clR: 0.66 },
    brakeG: 1.4, brakeBias: 0.57,
    audio: { pipe: 2.4, muffler: 4200, rasp: 0.75, intake: 0.9, whine: 0.3, turbo: 0, bov: 0, crackle: 0.5 },
  },
  {
    id: 'ford_gt', name: 'Ford GT', year: 2006, cls: 'super', price: 230000,
    blurb: 'A modern take on the car that won Le Mans four times. Supercharged V8, aluminium frame, six-speed manual.',
    mass: 1540, weightFront: 0.43, cogHeight: 0.43,
    engine: { layout: 'v8', disp: 5.4, idle: 750, limiter: 6900, shiftUp: 6550, inertia: 0.16,
      curve: [[0, 300], [750, 430], [1500, 560], [2500, 640], [3750, 678], [5000, 660], [6000, 625], [6500, 602], [6900, 540]], fric0: 20, fric1: 10 },
    gearbox: { ratios: [2.61, 1.71, 1.23, 0.94, 0.77, 0.63], reverse: 3.14, final: 3.36, shiftTime: 0.22, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 50, lock: 0.4 } },
    susp: { freqF: 1.95, freqR: 2.1, dampF: 0.42, dampR: 0.42, bump: 0.08, droop: 0.09, arbF: 24000, arbR: 15000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.07 },
    aero: { cd: 0.35, area: 2.0, clF: 0.1, clR: 0.22 },
    brakeG: 1.3, brakeBias: 0.58,
    audio: { pipe: 2.9, muffler: 3000, rasp: 0.6, intake: 0.4, whine: 0.6, turbo: 0, bov: 0, crackle: 0.5 },
  },
  {
    id: 'huracan', name: 'Lamborghini Huracan LP 610-4', year: 2015, cls: 'super', price: 245000,
    blurb: 'A 5.2 V10 with no turbos, four-wheel drive and a dual-clutch gearbox. Peak power comes at 8,250 rpm.',
    mass: 1532, weightFront: 0.43, cogHeight: 0.42,
    engine: { layout: 'v10', disp: 5.2, idle: 950, limiter: 8700, shiftUp: 8450, inertia: 0.1,
      curve: [[0, 260], [950, 350], [2500, 470], [4500, 525], [6500, 560], [7500, 545], [8250, 526], [8700, 470]], fric0: 18, fric1: 9 },
    gearbox: { ratios: [3.13, 2.2, 1.67, 1.32, 1.06, 0.87, 0.71], reverse: 2.9, final: 4.2, shiftTime: 0.05, type: 'dct' },
    drive: 'AWD', diffs: { split: 0.32, center: { type: 'lsd', preload: 50, lock: 0.3 }, front: { type: 'open' }, rear: { type: 'lsd', preload: 50, lock: 0.4 } },
    susp: { freqF: 2.1, freqR: 2.25, dampF: 0.45, dampR: 0.45, bump: 0.07, droop: 0.09, arbF: 26000, arbR: 17000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.08 },
    aero: { cd: 0.36, area: 2.0, clF: 0.14, clR: 0.28 },
    brakeG: 1.38, brakeBias: 0.59,
    audio: { pipe: 2.4, muffler: 4000, rasp: 0.75, intake: 0.8, whine: 0.25, turbo: 0, bov: 0, crackle: 0.7 },
  },
  {
    id: 'mclaren_720s', name: 'McLaren 720S', year: 2017, cls: 'super', price: 330000,
    blurb: 'Carbon tub, linked hydraulic dampers and 710 hp. Lighter than its rivals and it shows in every corner.',
    mass: 1419, weightFront: 0.42, cogHeight: 0.4,
    engine: { layout: 'v8flat', disp: 4.0, idle: 850, limiter: 8300, shiftUp: 8000, inertia: 0.09,
      curve: [[0, 260], [850, 360], [2000, 560], [3000, 690], [5500, 770], [6500, 745], [7500, 674], [8300, 560]], turbo: { share: 0.5, lag: 0.28, spool: 2200, full: 3300, als: false }, fric0: 17, fric1: 8 },
    gearbox: { ratios: [3.98, 2.61, 1.91, 1.48, 1.16, 0.91, 0.69], reverse: 3.0, final: 3.31, shiftTime: 0.045, type: 'dct' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 20, lock: 0.25 } },
    susp: { freqF: 2, freqR: 2.15, dampF: 0.46, dampR: 0.46, bump: 0.08, droop: 0.09, arbF: 18000, arbR: 12000, rcF: 0.04, rcR: 0.08 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.1 },
    aero: { cd: 0.33, area: 1.98, clF: 0.25, clR: 0.5 },
    brakeG: 1.42, brakeBias: 0.58,
    audio: { pipe: 2.3, muffler: 3600, rasp: 0.6, intake: 0.35, whine: 0.25, turbo: 0.6, bov: 0.5, crackle: 0.45 },
  },
  {
    id: 'f40', name: 'Ferrari F40', year: 1987, cls: 'super', price: 340000,
    blurb: 'Composite panels, no carpets and two turbos that arrive together. Nothing here is for comfort.',
    mass: 1235, weightFront: 0.41, cogHeight: 0.42,
    engine: { layout: 'v8flat', disp: 2.9, idle: 950, limiter: 7750, shiftUp: 7450, inertia: 0.11,
      curve: [[0, 140], [950, 200], [2200, 310], [3200, 470], [4000, 577], [5500, 560], [7000, 485], [7750, 390]], turbo: { share: 0.55, lag: 0.6, spool: 2700, full: 4000, als: false }, fric0: 15, fric1: 8 },
    gearbox: { ratios: [2.769, 1.722, 1.228, 0.963, 0.767], reverse: 2.7, final: 3.72, shiftTime: 0.24, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 40, lock: 0.35 } },
    susp: { freqF: 1.95, freqR: 2.1, dampF: 0.41, dampR: 0.41, bump: 0.08, droop: 0.09, arbF: 21000, arbR: 13000, rcF: 0.05, rcR: 0.09 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.06 },
    aero: { cd: 0.34, area: 1.9, clF: 0.14, clR: 0.36 },
    brakeG: 1.28, brakeBias: 0.58,
    audio: { pipe: 2.5, muffler: 3200, rasp: 0.65, intake: 0.35, whine: 0.35, turbo: 0.9, bov: 0.9, crackle: 0.75 },
  },
  {
    id: 'carrera_gt', name: 'Porsche Carrera GT', year: 2004, cls: 'super', price: 420000,
    blurb: 'A cancelled Le Mans V10 in a carbon road car. Tiny clutch, manual gearbox, no stability control.',
    mass: 1380, weightFront: 0.42, cogHeight: 0.4,
    engine: { layout: 'v10', disp: 5.7, idle: 900, limiter: 8400, shiftUp: 8150, inertia: 0.08,
      curve: [[0, 260], [900, 360], [2500, 480], [4000, 550], [5750, 590], [7000, 570], [8000, 536], [8400, 480]], fric0: 18, fric1: 9 },
    gearbox: { ratios: [3.2, 1.87, 1.36, 1.07, 0.9, 0.75], reverse: 2.9, final: 4.44, shiftTime: 0.19, type: 'manual' },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 45, lock: 0.4 } },
    susp: { freqF: 2.05, freqR: 2.2, dampF: 0.44, dampR: 0.44, bump: 0.07, droop: 0.09, arbF: 24000, arbR: 16000, rcF: 0.04, rcR: 0.08 },
    steer: { lock: 31 }, tyres: { type: 'sport', options: ['sport', 'road'], grip: 1.09 },
    aero: { cd: 0.38, area: 1.94, clF: 0.18, clR: 0.4 },
    brakeG: 1.4, brakeBias: 0.58,
    audio: { pipe: 2.3, muffler: 4200, rasp: 0.8, intake: 0.9, whine: 0.3, turbo: 0, bov: 0, crackle: 0.45 },
  },
  {
    id: 'gt_one', name: 'Toyota GT-One', year: 1998, cls: 'prototype', price: 460000,
    blurb: 'A Le Mans prototype that met the road car rules by a very short distance. Twin-turbo V8, tunnels front to rear.',
    mass: 920, weightFront: 0.45, cogHeight: 0.32,
    engine: { layout: 'v8flat', disp: 3.6, idle: 1300, limiter: 8000, shiftUp: 7600, inertia: 0.08,
      curve: [[0, 260], [1300, 350], [3000, 500], [4200, 640], [5000, 660], [6000, 640], [7000, 575], [8000, 470]], turbo: { share: 0.5, lag: 0.3, spool: 3000, full: 4200, als: false }, fric0: 16, fric1: 8 },
    gearbox: { ratios: [2.9, 2.1, 1.65, 1.36, 1.15, 1.0], reverse: 3.0, final: 3.4, shiftTime: 0.05, type: 'sequential', straightCut: true },
    drive: 'RWD', diffs: { rear: { type: 'lsd', preload: 100, lock: 0.42 } },
    susp: { freqF: 3, freqR: 3.2, dampF: 0.56, dampR: 0.56, bump: 0.05, droop: 0.06, arbF: 40000, arbR: 30000, rcF: 0.05, rcR: 0.08 },
    steer: { lock: 24 }, tyres: { type: 'slick', options: ['slick'], grip: 1.02 },
    aero: { cd: 0.5, area: 1.9, clF: 1.05, clR: 1.6 },
    brakeG: 1.8, brakeBias: 0.59,
    audio: { pipe: 2.4, muffler: 3800, rasp: 0.7, intake: 0.4, whine: 0.85, turbo: 0.55, bov: 0.3, crackle: 0.5 },
  },
];

// Makers, for grouping cars in lists. The maker is the first word of the name unless listed here.
const MAKER_NAMES = { Austin: 'Mini', Datsun: 'Nissan', 'Sauber-Mercedes': 'Mercedes-Benz', 'Mercedes-AMG': 'Mercedes-Benz', Aston: 'Aston Martin' };
export const COUNTRY = {
  AC: 'United Kingdom', 'Aston Martin': 'United Kingdom', Audi: 'Germany', BMW: 'Germany', Bugatti: 'France', Chevrolet: 'United States', Citroen: 'France',
  Dodge: 'United States', Ferrari: 'Italy', Ford: 'United States', Honda: 'Japan', Jaguar: 'United Kingdom', Koenigsegg: 'Sweden', Lamborghini: 'Italy',
  Lancia: 'Italy', Lotus: 'United Kingdom', Mazda: 'Japan', McLaren: 'United Kingdom', 'Mercedes-Benz': 'Germany', Mini: 'United Kingdom', Mitsubishi: 'Japan',
  Nissan: 'Japan', Peugeot: 'France', Porsche: 'Germany', Renault: 'France', Subaru: 'Japan', Toyota: 'Japan', Volkswagen: 'Germany',
};
export const makerOf = car => { const w = car.name.split(' ')[0]; return MAKER_NAMES[w] || w; };
// name as shown under its maker's heading
export const modelName = car => { const m = makerOf(car); return car.name.startsWith(m + ' ') ? car.name.slice(m.length + 1) : car.name.startsWith('Austin ') ? car.name.slice(7) : car.name; };
// cars grouped by maker: [[maker, cars]], makers in alphabetical order, cheapest car first
export function byMaker(cars) {
  const g = new Map();
  for (const c of cars) { const m = makerOf(c); if (!g.has(m)) g.set(m, []); g.get(m).push(c); }
  return [...g].sort((a, b) => a[0].localeCompare(b[0])).map(([m, l]) => [m, l.sort((a, b) => a.price - b.price)]);
}

export const CAR_BY_ID = Object.fromEntries(CARS.map(c => [c.id, c]));

// Builds the physics spec from the roster entry, the model geometry and a tuning setup.
export function buildSpec(car, geo, tune = {}) {
  const t = fullTune(car, tune);
  const r = geo.wheels.reduce((a, w) => a + w.r, 0) / 4;
  const spec = structuredClone(car);
  spec.geo = geo;
  spec.wheelInertia = r * r * (car.wheelK ?? (car.mass > 1800 ? 22 : car.mass < 900 ? 11 : 15));
  spec.gearbox.final = car.gearbox.final * t.finalDrive;
  spec.diffs = structuredClone(car.diffs);
  for (const k of ['front', 'rear', 'center']) {
    const d = spec.diffs[k];
    if (d && d.type === 'lsd') d.lock = Math.min(0.95, d.lock * t.diffLock);
  }
  spec.susp.freqF *= t.springF; spec.susp.freqR *= t.springR;
  // dampers keep their own rate when the springs change, so stiffer springs need stiffer dampers
  spec.susp.dampF *= t.dampF / t.springF; spec.susp.dampR *= t.dampR / t.springR;
  spec.susp.rebound = t.rebound;
  spec.susp.arbF *= t.arbF; spec.susp.arbR *= t.arbR;
  // ride height: moves the centre of gravity, uses up bump travel, and nose-down rake shifts downforce forward
  const dF = (t.rideF - 1) * RIDE, dR = (t.rideR - 1) * RIDE;
  spec.cogHeight = car.cogHeight + (dF + dR) / 2;
  spec.susp.bump = Math.max(0.03, (car.susp.bump ?? 0.09) + (dF + dR) * 0.3);
  const rake = Math.max(-0.12, Math.min(0.12, (dR - dF) * 3));
  spec.ride = rideOf(car, t);
  spec.aero.clF = car.aero.clF * (car.aero.clF > 0.2 ? t.aero * (1 + rake) : 1);
  spec.aero.clR = car.aero.clR * (car.aero.clR > 0.2 ? t.aero * (1 - rake) : 1);
  spec.aero.cd = car.aero.cd * (car.aero.clR > 0.2 ? 0.85 + 0.15 * t.aero : 1);
  spec.brakes = brakes(car.mass, r, car.brakeG ?? 1.3, t.brakeBias, car.hydroHandbrake ? car.mass * 2.6 : 0);
  spec.tyres = { ...car.tyres, type: car.tyres.options.includes(t.tyre) ? t.tyre : car.tyres.type };
  // front share of tyre grip: road cars are set up to run wide first, racing cars to turn in
  spec.tyres.balance = car.tyres.balance ?? { FWD: -0.035, AWD: -0.02, RWD: -0.012 }[car.drive];
  spec.steer = { ...car.steer, lock: car.steer.lock * t.steerLock, ratio: t.steerRatio };
  // racing cars and hypercars carry their mass between the axles, so they change direction faster
  spec.inertiaScale = car.inertiaScale ?? { prototype: 0.62, groupc: 0.62, hyper: 0.7, super: 0.74 }[car.cls] ?? 0.8;
  return spec;
}

export function defaultTune(car) {
  return { finalDrive: 1, diffLock: 1, springF: 1, springR: 1, dampF: 1, dampR: 1, rebound: 1, arbF: 1, arbR: 1, rideF: 1, rideR: 1,
    aero: 1, brakeBias: car.brakeBias ?? 0.62, tyre: car.tyres.type, steerLock: 1, steerRatio: 1 };
}

// Setting ranges. Standard suspension allows small changes; a suspension kit (susp level
// 1 road, 2 track, 3 rally) opens them up. Competition cars come fully adjustable.
const RIDE = 0.1; // metres of body height per unit of the ride height setting
const RANGE = [
  { spring: [0.8, 1.25], damp: [0.75, 1.3], arb: [0.4, 1.7], ride: [0.85, 1.2] },
  { spring: [0.75, 1.4], damp: [0.65, 1.5], arb: [0.2, 2], ride: [0.75, 1.2] },
  { spring: [0.75, 1.5], damp: [0.55, 1.7], arb: [0, 2.3], ride: [0.7, 1.2] },
  { spring: [0.7, 1.3], damp: [0.55, 1.7], arb: [0, 1.8], ride: [0.9, 1.4] },
];
export function tuneRange(car) {
  const race = car.cls === 'prototype' || car.cls === 'groupc';
  const R = RANGE[car.kit || (race ? 2 : car.works || car.cls === 'offroad' ? 3 : 0)];
  const ride = race ? [0.9, 1.1] : R.ride;
  return { springF: R.spring, springR: R.spring, dampF: R.damp, dampR: R.damp, rebound: [0.7, 1.4], arbF: R.arb, arbR: R.arb, rideF: ride, rideR: ride };
}
// a saved setup made complete: defaults filled in, older saves converted, values kept in range
export function fullTune(car, tune = {}) {
  const t = { ...defaultTune(car), ...(tune.damper ? { dampF: tune.damper, dampR: tune.damper } : {}), ...(tune.rideHeight ? { rideF: tune.rideHeight, rideR: tune.rideHeight } : {}), ...tune };
  for (const [k, [a, b]] of Object.entries(tuneRange(car))) t[k] = Math.min(b, Math.max(a, t[k]));
  return t;
}
// height of the body above standard at each axle, in metres, as [front, rear]
export const rideOf = (car, tune) => { const t = fullTune(car, tune), k = car.kitRide || 0; return [k + (t.rideF - 1) * RIDE, k + (t.rideR - 1) * RIDE]; };
// real spring rates at the wheel, N/mm, as [front, rear]
export const springRates = (car, tune) => {
  const t = fullTune(car, tune), k = (m, f) => m * (2 * Math.PI * f) ** 2 / 1000;
  return [k(car.mass * car.weightFront / 2, car.susp.freqF * t.springF), k(car.mass * (1 - car.weightFront) / 2, car.susp.freqR * t.springR)];
};

// Converts pipeline metadata (Blender frame) to the game frame (+X right, +Y up, -Z forward).
export function geoFromMeta(meta) {
  const order = ['FL', 'FR', 'RL', 'RR'];
  const wheels = order.map(k => {
    const w = meta.wheels[k];
    return { x: w.x, y: w.z, z: -w.y, r: w.radius, w: Math.max(0.15, w.width) };
  });
  // centre laterally on the wheel track (some models are slightly off-centre)
  const offsetX = wheels.reduce((a, w) => a + w.x, 0) / 4;
  for (const w of wheels) w.x -= offsetX;
  const mn = meta.bbox.min, mx = meta.bbox.max;
  return {
    wheels,
    offsetX,
    length: mx[1] - mn[1],
    width: mx[0] - mn[0],
    height: mx[2],
    centerZ: -(mn[1] + mx[1]) / 2,
    eye: meta.eye && { x: meta.eye[0] - offsetX, y: meta.eye[1], z: meta.eye[2] },
    steer: meta.steer ? { x: meta.steer.x, y: meta.steer.z, z: -meta.steer.y, axis: [meta.steer.axis[0], meta.steer.axis[2], -meta.steer.axis[1]] } : null,
  };
}

// Rough performance index used to group cars for events (higher = quicker).
export function perfIndex(car) {
  const peak = Math.max(...car.engine.curve.map(([rpm, t]) => rpm * t)) * 2 * Math.PI / 60 / 1000 + (car.hybrid ? (car.hybrid.kw ?? 120) * 0.6 : 0); // kW
  const pw = peak / car.mass * 1000;
  const aero = (car.aero.clF + car.aero.clR) * 40;
  const g = { road: 0, vintage: -10, sport: 15, gravel: 5, offroad: 0, slick: 40 }[car.tyres.type] || 0;
  return Math.round(pw * 1.6 + aero + g + 80);
}

// Paint for AI cars. Racing cars run their real livery first and hue-shifted versions
// of it after that; hypercars get solid colours (a hue shift does nothing to silver).
const HYPER_PAINT = ['#b3121b', '#e8590c', '#f2b705', '#0b5d3b', '#0d3b8c', '#1b87c9', '#4a1f7a', '#ecebe6', '#1a1b1e', '#8d9298'];
export function aiPaint(carId, nth, k = Math.random()) {
  const cls = CAR_BY_ID[carId]?.cls;
  if (cls === 'hyper' || cls === 'super') return { color: HYPER_PAINT[Math.floor(k * HYPER_PAINT.length + nth * 3) % HYPER_PAINT.length] };
  if (cls === 'groupc' || cls === 'prototype') return nth === 0 ? {} : { hue: (nth * 0.31) % 1, sat: 0.9 };
  return { hue: (0.05 + k * 0.9) % 1, sat: 0.85 + k * 0.3 };
}
// paints for a whole grid: list of car ids in, list of paints out; `taken` = the player's car
export function gridPaints(ids, rnd = Math.random, taken = null) {
  const seen = taken ? { [taken]: 1 } : {};
  return ids.map(id => { const n = seen[id] || 0; seen[id] = n + 1; return aiPaint(id, n, rnd()); });
}
