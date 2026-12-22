// Cached heavy resources: location tracks and their rendered worlds, racing lines per
// layout, car geometry metadata. A location's world is kept while events stay there.
import { buildCircuit, buildRally, LOCATIONS } from '../world/tracks.js';
import { buildWorld } from '../render/worldview.js';
import { RacingLine } from '../ai/line.js';
import { geoFromMeta } from '../data/cars.js';

let current = null; // { id, quality key, track, world, lines: Map }
const geoCache = new Map();
const trackCache = new Map();

// the location's road without its rendered world (map thumbnails, setup screens)
export function baseTrack(locId) {
  if (!trackCache.has(locId)) trackCache.set(locId, locId === 'rally' ? buildRally() : buildCircuit());
  return trackCache.get(locId);
}

export function layoutOf(locId, layoutId) {
  const loc = LOCATIONS[locId];
  return loc.layouts.find(l => l.id === layoutId) || loc.layouts[0];
}

export async function getLocation(locId, quality, onProgress = () => {}) {
  const qk = JSON.stringify(quality);
  if (current && current.id === locId && current.qk === qk) return current;
  if (current) { current.world.dispose?.(); current = null; }
  onProgress(0.02, 'Terrain');
  await new Promise(r => setTimeout(r, 0));
  const track = baseTrack(locId);
  const base = { id: locId, qk, track, lines: new Map(), reversed: null };
  base.line = new RacingLine(track);
  base.lines.set(false, base.line);
  base.world = await buildWorld(track, { line: base.line, quality, onProgress: (f, l) => onProgress(0.05 + f * 0.9, l) });
  current = base;
  return base;
}

// the track an event runs on: the location's track, or the same road driven backwards
export function eventTrack(loc, reverse) {
  if (!reverse) return { track: loc.track, line: loc.line };
  if (!loc.reversed) loc.reversed = loc.track.reversed();
  if (!loc.lines.has(true)) loc.lines.set(true, new RacingLine(loc.reversed));
  return { track: loc.reversed, line: loc.lines.get(true) };
}

export async function carGeo(id) {
  if (!geoCache.has(id)) geoCache.set(id, fetch(`assets/cars/${id}.json`).then(r => r.json()).then(geoFromMeta));
  return geoCache.get(id);
}
