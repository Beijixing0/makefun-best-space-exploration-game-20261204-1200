// Star system generation and the step rules. DOM-free: safe to import from Node.
// The world is a fixed star system built from a seeded RNG, so the same seed always
// builds the same system. step() advances it in fixed steps under a thrust vector.
import {
  STEP, WORLD, QUOTA, STORM_SECONDS, SCAN_RANGE, HARVEST_RANGE, DOCK_RANGE,
  REFUEL_RANGE, DEPOT_RANGE, SHIP, HARVEST_COOLDOWN, SCAN_COOLDOWN, SCAN_BONUS,
} from './config.js';
import { range, createRandom } from './random.js';
import { stepShip } from './ship.js';

export const EVENT_NONE = 0;
export const EVENT_SCAN = 1;
export const EVENT_HARVEST = 2;
export const EVENT_HIT = 4;
export const EVENT_DOCK = 8;
export const EVENT_WIN = 16;
export const EVENT_OVER = 32;
export const EVENT_BANNER = 64;

export const KIND_STATION = 'station';
export const KIND_PLANET = 'planet';
export const KIND_SITE = 'site';
export const KIND_DEPOT = 'depot';

function makeBody(rng, def) {
  return {
    id: def.id,
    name: def.name,
    kind: def.kind,
    x: def.x + range(rng, -36, 36),
    y: def.y + range(rng, -36, 36),
    r: def.r,
    resource: def.resource || null,
    value: def.value || 0,
    units: def.units || 0,
    unitsMax: def.units || 0,
    scanned: false,
    color: def.color,
    color2: def.color2 || def.color,
    blurb: def.blurb || '',
  };
}

function makeAsteroid(rng, cx, cy, spread) {
  const angle = rng() * Math.PI * 2;
  const dist = Math.sqrt(rng()) * spread;
  const verts = [];
  const n = 7 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i += 1) verts.push(range(rng, 0.7, 1.25));
  return {
    x: cx + Math.cos(angle) * dist,
    y: cy + Math.sin(angle) * dist,
    vx: range(rng, -9, 9),
    vy: range(rng, -9, 9),
    r: range(rng, 10, 26),
    rot: rng() * Math.PI * 2,
    spin: range(rng, -0.4, 0.4),
    verts,
  };
}

export function createWorld(seedOrRng) {
  // Accept a seed number (deterministic resets) or an rng function (one build).
  const seed = typeof seedOrRng === 'number' ? seedOrRng : 0;
  let rng = typeof seedOrRng === 'function' ? seedOrRng : createRandom(seed);
  const world = {
    rng,
    seed,
    state: null,
  };

  function buildState() {
    const stars = [];
    for (let i = 0; i < 520; i += 1) {
      stars.push({
        x: rng() * WORLD.width,
        y: rng() * WORLD.height,
        r: range(rng, 0.5, 1.9),
        tw: range(rng, 0, Math.PI * 2),
        layer: rng() < 0.5 ? 0 : 1,
      });
    }
    const nebulas = [];
    const nebColors = ['rgba(90, 60, 160, 0.10)', 'rgba(30, 110, 140, 0.10)', 'rgba(160, 70, 90, 0.08)'];
    for (let i = 0; i < 9; i += 1) {
      nebulas.push({
        x: rng() * WORLD.width,
        y: rng() * WORLD.height,
        r: range(rng, 180, 420),
        color: nebColors[i % nebColors.length],
      });
    }
    const bodies = [
      makeBody(rng, { id: 'haven', name: 'Haven Ring', kind: KIND_STATION, x: 320, y: 900, r: 48, color: '#7fd4ff', blurb: 'Home station — dock to refuel, repair and deliver salvage.' }),
      makeBody(rng, { id: 'vermilion', name: 'Vermilion', kind: KIND_PLANET, x: 1350, y: 470, r: 92, resource: 'titanium', value: 40, units: 8, color: '#e07840', color2: '#b34a22', blurb: 'Desert world — titanium deposits under the dunes.' }),
      makeBody(rng, { id: 'tethys', name: 'Tethys Deep', kind: KIND_PLANET, x: 2050, y: 1260, r: 82, resource: 'water ice', value: 35, units: 8, color: '#9fd8ef', color2: '#4d8fb8', blurb: 'Ice world — water ice locked in the glaciers.' }),
      makeBody(rng, { id: 'ember', name: 'Ember', kind: KIND_PLANET, x: 950, y: 1490, r: 72, resource: 'helium-3', value: 50, units: 6, color: '#ff9a3d', color2: '#c22e12', blurb: 'Volcanic world — helium-3 venting from the lava fields.' }),
      makeBody(rng, { id: 'meridian', name: 'Wreck of the Meridian', kind: KIND_SITE, x: 1860, y: 420, r: 42, resource: 'salvage', value: 45, units: 5, color: '#c8b98a', color2: '#8a7a52', blurb: 'A dead freighter, drifting for decades. Valuable scrap inside.' }),
      makeBody(rng, { id: 'anomaly', name: 'Signal Anomaly', kind: KIND_SITE, x: 2260, y: 720, r: 38, resource: 'alien relic', value: 60, units: 2, color: '#b78cff', color2: '#6a3fd4', blurb: 'A signal with no known source. Something old is out here.' }),
      makeBody(rng, { id: 'depot-a', name: 'Fuel Depot K-7', kind: KIND_DEPOT, x: 1150, y: 1010, r: 22, color: '#3ddc97', blurb: 'Automated fuel cache — drift close to refuel.' }),
      makeBody(rng, { id: 'depot-b', name: 'Fuel Depot K-9', kind: KIND_DEPOT, x: 1980, y: 880, r: 22, color: '#3ddc97', blurb: 'Automated fuel cache — drift close to refuel.' }),
    ];
    const asteroids = [];
    const fields = [
      { x: 1550, y: 950, spread: 260, n: 18 },
      { x: 700, y: 420, spread: 200, n: 12 },
      { x: 2150, y: 1550, spread: 180, n: 10 },
    ];
    for (const f of fields) {
      for (let i = 0; i < f.n; i += 1) asteroids.push(makeAsteroid(rng, f.x, f.y, f.spread));
    }
    for (let i = 0; i < 8; i += 1) {
      asteroids.push(makeAsteroid(rng, range(rng, 300, 2300), range(rng, 300, 1500), 60));
    }
    const station = bodies[0];
    return {
      time: 0,
      timer: STORM_SECONDS,
      ship: { x: station.x + 130, y: station.y + 60, vx: 0, vy: 0, angle: -0.6, fuel: SHIP.fuelMax, hull: SHIP.hullMax, thrusting: false, thrustX: 0, thrustY: 0 },
      credits: 0,
      cargo: 0,
      bodies,
      asteroids,
      stars,
      nebulas,
      particles: [],
      rings: [],
      log: ['Mission start — salvage 600 credits, then dock at Haven Ring.'],
      banner: null,
      docked: false,
      won: false,
      over: false,
      overReason: '',
      shake: 0,
      harvestCooldown: 0,
      scanCooldown: 0,
      hitCooldown: 0,
      strandedT: 0,
      stormWarned: false,
      nav: null,
    };
  }

  function addLog(state, text) {
    state.log.push(text);
    if (state.log.length > 40) state.log.shift();
  }

  function showBanner(state, title, sub) {
    state.banner = { title, sub: sub || '', t: 0, dur: 3.2 };
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  function nearestBody(state, kind) {
    let best = null;
    let bestD = Infinity;
    for (const b of state.bodies) {
      if (kind && b.kind !== kind) continue;
      const d = dist(state.ship.x, state.ship.y, b.x, b.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best ? { body: best, d: bestD } : null;
  }

  function nearRefuel(state) {
    const s = state.ship;
    for (const b of state.bodies) {
      if (b.kind === KIND_STATION && dist(s.x, s.y, b.x, b.y) < REFUEL_RANGE) return b;
      if (b.kind === KIND_DEPOT && dist(s.x, s.y, b.x, b.y) < DEPOT_RANGE) return b;
    }
    return null;
  }

  function scan(state) {
    if (state.scanCooldown > 0) return EVENT_NONE;
    const found = nearestBody(state);
    if (!found || found.d > SCAN_RANGE + (found.body.r || 0)) return EVENT_NONE;
    const b = found.body;
    state.scanCooldown = SCAN_COOLDOWN;
    state.rings.push({ x: b.x, y: b.y, r: b.r + 6, alpha: 1 });
    if (b.kind === KIND_STATION || b.kind === KIND_DEPOT) {
      addLog(state, `Scanned ${b.name} — ${b.blurb}`);
      return EVENT_SCAN;
    }
    if (!b.scanned) {
      b.scanned = true;
      state.credits += SCAN_BONUS;
      addLog(state, `Scanned ${b.name} — ${b.resource} deposit (+${SCAN_BONUS} cr)`);
      showBanner(state, `Discovered: ${b.name}`, `${b.resource} deposit found — harvest with Space`);
      return EVENT_SCAN | EVENT_BANNER;
    }
    addLog(state, `Scanned ${b.name} — ${b.resource}, ${b.units} unit${b.units === 1 ? '' : 's'} left`);
    return EVENT_SCAN;
  }

  function harvest(state) {
    if (state.harvestCooldown > 0) return EVENT_NONE;
    const found = nearestBody(state);
    if (!found) return EVENT_NONE;
    const b = found.body;
    if (b.kind !== KIND_PLANET && b.kind !== KIND_SITE) return EVENT_NONE;
    if (found.d > b.r + HARVEST_RANGE) return EVENT_NONE;
    if (!b.scanned) {
      addLog(state, `${b.name} is unscanned — scan it first (click it).`);
      return EVENT_NONE;
    }
    if (b.units <= 0) {
      addLog(state, `${b.name} is depleted.`);
      return EVENT_NONE;
    }
    state.harvestCooldown = HARVEST_COOLDOWN;
    b.units -= 1;
    state.cargo += 1;
    state.credits += b.value;
    state.particles.push({ x: b.x, y: b.y, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 3, color: '#ffd166', kind: 'spark' });
    addLog(state, `Harvested ${b.resource} at ${b.name} (+${b.value} cr)`);
    if (state.credits >= QUOTA) showBanner(state, 'Quota reached!', 'Return to Haven Ring and dock (E)');
    return EVENT_HARVEST;
  }

  function dock(state) {
    const station = state.bodies[0];
    if (dist(state.ship.x, state.ship.y, station.x, station.y) > DOCK_RANGE) return EVENT_NONE;
    if (!state.docked) {
      state.docked = true;
      state.ship.vx = 0;
      state.ship.vy = 0;
      addLog(state, 'Docked at Haven Ring.');
      if (state.credits >= QUOTA) {
        state.won = true;
        showBanner(state, 'Mission complete!', `Delivered ${state.credits} credits of salvage`);
        return EVENT_DOCK | EVENT_WIN;
      }
      showBanner(state, 'Docked at Haven Ring', 'Refuelling and repairing…');
      return EVENT_DOCK;
    }
    return EVENT_NONE;
  }

  function step(state, dt, input, attract) {
    if (state.won || state.over) return EVENT_NONE;
    let events = EVENT_NONE;
    state.time += dt;

    if (!attract) {
      state.timer -= dt;
      if (state.timer <= 60 && !state.stormWarned) {
        state.stormWarned = true;
        showBanner(state, 'Solar storm approaching!', '60 seconds — finish up and dock');
        events |= EVENT_BANNER;
      }
      if (state.timer <= 0) {
        state.timer = 0;
        state.over = true;
        state.overReason = state.credits >= QUOTA
          ? 'The storm hit before you docked with the quota.'
          : 'The solar storm hit before the quota was met.';
        addLog(state, 'The solar storm arrived.');
        return events | EVENT_OVER;
      }
    }

    const ship = state.ship;
    if (state.docked) {
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + 50 * dt);
      ship.hull = Math.min(SHIP.hullMax, ship.hull + 5 * dt);
      if (input && (input.ax !== 0 || input.ay !== 0)) {
        state.docked = false;
        addLog(state, 'Undocked from Haven Ring.');
      }
    } else {
      stepShip(ship, input ? input.ax : 0, input ? input.ay : 0, dt);
      if (ship.thrusting) {
        for (let i = 0; i < SHIP.thrustParticles; i += 1) {
          const back = ship.angle + Math.PI;
          state.particles.push({
            x: ship.x + Math.cos(back) * 16 + range(world.rng, -4, 4),
            y: ship.y + Math.sin(back) * 16 + range(world.rng, -4, 4),
            vx: Math.cos(back) * 60 + range(world.rng, -20, 20),
            vy: Math.sin(back) * 60 + range(world.rng, -20, 20),
            life: 0.45, max: 0.45, size: range(world.rng, 2, 4), color: '#ffb347', kind: 'flame',
          });
        }
      }
      // Refuel near the station or a depot.
      if (nearRefuel(state)) ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + 30 * dt);
      // Stranded: no fuel, barely moving, nowhere to refuel.
      if (ship.fuel <= 0 && Math.hypot(ship.vx, ship.vy) < 15 && !nearRefuel(state)) {
        state.strandedT += dt;
        if (state.strandedT > 3) {
          state.over = true;
          state.overReason = 'Out of fuel, adrift far from any station.';
          addLog(state, 'Fuel exhausted — adrift.');
          return events | EVENT_OVER;
        }
      } else {
        state.strandedT = 0;
      }
    }

    // Asteroids drift, spin, bounce off the system edge.
    for (const a of state.asteroids) {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.spin * dt;
      if (a.x < a.r) { a.x = a.r; a.vx = Math.abs(a.vx); }
      if (a.x > WORLD.width - a.r) { a.x = WORLD.width - a.r; a.vx = -Math.abs(a.vx); }
      if (a.y < a.r) { a.y = a.r; a.vy = Math.abs(a.vy); }
      if (a.y > WORLD.height - a.r) { a.y = WORLD.height - a.r; a.vy = -Math.abs(a.vy); }
      // Collision with the ship.
      if (!state.docked && state.hitCooldown <= 0) {
        const d = dist(ship.x, ship.y, a.x, a.y);
        if (d < a.r + SHIP.radius - 2) {
          const impact = Math.hypot(ship.vx - a.vx, ship.vy - a.vy);
          const dmg = Math.round(6 + Math.min(14, impact / 22));
          ship.hull -= dmg;
          state.hitCooldown = 1.0;
          state.shake = Math.min(14, 6 + impact / 30);
          const push = Math.max(60, impact * 0.6);
          const nx = (ship.x - a.x) / (d || 1);
          const ny = (ship.y - a.y) / (d || 1);
          ship.vx += nx * push;
          ship.vy += ny * push;
          addLog(state, `Asteroid impact! Hull -${dmg}.`);
          events |= EVENT_HIT;
          if (ship.hull <= 0) {
            ship.hull = 0;
            state.over = true;
            state.overReason = 'Hull destroyed by an asteroid impact.';
            addLog(state, 'Hull destroyed.');
            return events | EVENT_OVER;
          }
        }
      }
    }

    // Cooldowns, particles, rings, banner, shake.
    state.harvestCooldown = Math.max(0, state.harvestCooldown - dt);
    state.scanCooldown = Math.max(0, state.scanCooldown - dt);
    state.hitCooldown = Math.max(0, state.hitCooldown - dt);
    state.shake = Math.max(0, state.shake - dt * 22);
    if (state.banner) {
      state.banner.t += dt;
      if (state.banner.t > state.banner.dur) state.banner = null;
    }
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.rings.length - 1; i >= 0; i -= 1) {
      const r = state.rings[i];
      r.r += 260 * dt;
      r.alpha -= dt * 0.9;
      if (r.alpha <= 0) state.rings.splice(i, 1);
    }
    // Star twinkle.
    for (const s of state.stars) s.tw += dt * 2;

    if (!attract && input) {
      if (input.scan) events |= scan(state);
      if (input.harvest) events |= harvest(state);
      if (input.dock) events |= dock(state);
    }
    return events;
  }

  world.reset = function reset() {
    // Rebuild from the same seed so a reset always gives the same system.
    rng = createRandom(world.seed);
    world.rng = rng;
    world.state = buildState();
  };
  world.step = function stepWorld(dt, input, attract) {
    return step(world.state, dt, input || { ax: 0, ay: 0 }, !!attract);
  };
  world.nearestBody = (state, kind) => nearestBody(state || world.state, kind);
  world.nearRefuel = (state) => nearRefuel(state || world.state);
  world.dist = dist;
  world.reset();
  return world;
}
