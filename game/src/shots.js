// Screenshot scenes: each plays the real rules forward from a fresh seeded world
// for a fixed number of steps, steered by a simple autopilot (fly to the nearest
// unscanned body, scan it, harvest, move on; refuel when low; dock when the quota
// is met), so each frame is what real play looks like and the same seed always
// gives the same frame. The autopilot is also exported for headless testing.
import { STEP, QUOTA, SCAN_RANGE, HARVEST_RANGE, DOCK_RANGE, SHIP } from './config.js';
import { EVENT_WIN, EVENT_OVER, KIND_STATION, KIND_DEPOT } from './world.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_WIN, SCREEN_OVER } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const END_LIMIT_SECONDS = 480;
const SAMPLE = STEP;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Thrust vector that steers the ship toward (tx, ty) with an arrive slowdown. */
export function steerTo(state, tx, ty) {
  const s = state.ship;
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return { ax: 0, ay: 0 };
  const want = Math.min(280, 60 + d * 0.9);
  const dvx = (dx / d) * want - s.vx;
  const dvy = (dy / d) * want - s.vy;
  let ax = clamp(dvx / 120, -1, 1);
  let ay = clamp(dvy / 120, -1, 1);
  // Asteroid avoidance: push away from any rock getting close.
  for (const a of state.asteroids) {
    const adx = s.x - a.x;
    const ady = s.y - a.y;
    const ad = Math.hypot(adx, ady);
    if (ad < a.r + 90 && ad > 1) {
      const w = (a.r + 90 - ad) / 90;
      ax += (adx / ad) * w * 1.2;
      ay += (ady / ad) * w * 1.2;
    }
  }
  const m = Math.hypot(ax, ay);
  if (m > 1) { ax /= m; ay /= m; }
  return { ax, ay };
}

/**
 * One autopilot decision for the current state. `targetId` forces a single body
 * (used by the discover scene). Returns a world.step input object.
 */
export function autopilot(state, world, targetId) {
  const s = state.ship;
  const input = { ax: 0, ay: 0, scan: false, harvest: false, dock: false };
  if (state.won || state.over) return input;
  const station = state.bodies[0];
  const stationD = Math.hypot(s.x - station.x, s.y - station.y);

  if (state.docked) {
    // Undock and fly on once refuelled/repaired.
    if (state.credits >= QUOTA) return input; // win is decided on dock
    if (s.fuel > 95 && s.hull > 95) {
      const away = steerTo(state, station.x + 300, station.y);
      return { ...input, ...away };
    }
    return input;
  }

  // Quota met: go home and dock.
  if (state.credits >= QUOTA) {
    if (stationD < DOCK_RANGE) return { ...input, dock: true };
    return { ...input, ...steerTo(state, station.x, station.y) };
  }

  // Low fuel: head for the nearest refuel point and sit there until full.
  if (s.fuel < 32) {
    let best = null;
    let bestD = Infinity;
    for (const b of state.bodies) {
      if (b.kind !== KIND_STATION && b.kind !== KIND_DEPOT) continue;
      const d = Math.hypot(s.x - b.x, s.y - b.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    const reach = best.kind === KIND_STATION ? 110 : 55;
    if (bestD < reach) {
      // Parked at the pump: no thrust, fuel climbs.
      const damp = { ax: clamp(-s.vx / 120, -1, 1), ay: clamp(-s.vy / 120, -1, 1) };
      return { ...input, ...damp };
    }
    return { ...input, ...steerTo(state, best.x, best.y) };
  }

  // Next salvage target: forced body, else the nearest body with units left.
  let target = null;
  let targetD = Infinity;
  for (const b of state.bodies) {
    if (b.kind !== 'planet' && b.kind !== 'site') continue;
    if (b.units <= 0) continue;
    if (targetId && b.id !== targetId) continue;
    const d = Math.hypot(s.x - b.x, s.y - b.y);
    if (d < targetD) { targetD = d; target = b; }
  }
  if (!target) return input; // nothing left to take
  if (!target.scanned && targetD < SCAN_RANGE + target.r) {
    return { ...input, scan: true, ...steerTo(state, target.x, target.y) };
  }
  if (target.scanned && targetD < target.r + HARVEST_RANGE) {
    // Hover and harvest; gentle station-keeping.
    const damp = { ax: clamp(-s.vx / 120, -1, 1), ay: clamp(-s.vy / 120, -1, 1) };
    return { ...input, harvest: true, ...damp };
  }
  return { ...input, ...steerTo(state, target.x, target.y) };
}

/** Run the autopilot forward until `stop(state)` is true or `limitSeconds` elapse. */
function runPilot(world, limitSeconds, stop, targetId) {
  const steps = Math.floor(limitSeconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (stop(world.state)) break;
    const events = world.step(SAMPLE, autopilot(world.state, world, targetId), false);
    if (events & (EVENT_WIN | EVENT_OVER)) break;
  }
}

/**
 * Set `world` to the named scene (start, play, discover or end) and return the
 * screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'start' || !name) {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { ax: 0, ay: 0 }, true);
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    // Stop mid-harvest: credits flowing, log filling, ship near a planet.
    runPilot(world, PLAY_SECONDS, (st) => st.credits >= 120);
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  if (name === 'discover') {
    runPilot(world, 240, (st) => st.bodies.find((b) => b.id === 'anomaly').scanned, 'anomaly');
    // One more second so the discovery banner is mid-flight and the log shows it.
    for (let i = 0; i < 1 / STEP; i += 1) world.step(STEP, { ax: 0, ay: 0 }, false);
    return { screen: SCREEN_PLAY };
  }
  // end: play to a conclusion.
  runPilot(world, END_LIMIT_SECONDS, (st) => st.won || st.over);
  if (world.state.won) return { screen: SCREEN_WIN };
  return { screen: SCREEN_OVER };
}
