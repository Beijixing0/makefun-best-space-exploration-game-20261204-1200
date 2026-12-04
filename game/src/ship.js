// Ship physics (pure math, DOM-free) and keyboard/mouse input handling.
import { SHIP, WORLD } from './config.js';

/** Advance the ship one step under a thrust vector ax, ay in [-1, 1]. Returns thrust magnitude. */
export function stepShip(ship, ax, ay, dt) {
  const mag = Math.hypot(ax, ay);
  if (mag > 0.01 && ship.fuel > 0) {
    const nx = ax / Math.max(1, mag);
    const ny = ay / Math.max(1, mag);
    ship.vx += nx * SHIP.accel * dt;
    ship.vy += ny * SHIP.accel * dt;
    ship.fuel = Math.max(0, ship.fuel - SHIP.fuelDrain * dt);
    ship.thrusting = true;
    ship.thrustX = nx;
    ship.thrustY = ny;
  } else {
    ship.thrusting = false;
  }
  // Drag: gentle drift, never a full stop.
  const damp = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= damp;
  ship.vy *= damp;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // Soft bounce off the edge of the charted system.
  if (ship.x < SHIP.radius) { ship.x = SHIP.radius; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > WORLD.width - SHIP.radius) { ship.x = WORLD.width - SHIP.radius; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < SHIP.radius) { ship.y = SHIP.radius; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > WORLD.height - SHIP.radius) { ship.y = WORLD.height - SHIP.radius; ship.vy = -Math.abs(ship.vy) * 0.5; }
  const moving = Math.hypot(ship.vx, ship.vy);
  if (moving > 12) ship.angle = Math.atan2(ship.vy, ship.vx);
  return mag;
}

/** Keyboard + mouse state. Created by main.js; read once per frame via take(). */
export function createInput(canvas) {
  const keys = new Set();
  const state = {
    mouse: { x: 0, y: 0, down: false, clicked: false, worldX: 0, worldY: 0 },
    actions: 0,
  };
  const ACTION = { scan: 1, harvest: 2, dock: 4, confirm: 8, pause: 16, mute: 32, restart: 64 };
  state.ACTION = ACTION;

  function key(e) {
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  }
  window.addEventListener('keydown', (e) => {
    const k = key(e);
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) || e.key === ' ') e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === ' ') state.actions |= ACTION.harvest | ACTION.confirm;
    if (k === 'e' || k === 'E') state.actions |= ACTION.dock;
    if (k === 'p' || k === 'P') state.actions |= ACTION.pause;
    if (k === 'm' || k === 'M') state.actions |= ACTION.mute;
    if (k === 'r' || k === 'R') state.actions |= ACTION.restart;
    if (k === 'Enter') state.actions |= ACTION.confirm;
  });
  window.addEventListener('keyup', (e) => keys.delete(key(e)));
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.mouse.x = e.clientX - rect.left;
    state.mouse.y = e.clientY - rect.top;
  });
  canvas.addEventListener('mousedown', (e) => {
    state.mouse.down = true;
    const rect = canvas.getBoundingClientRect();
    state.mouse.x = e.clientX - rect.left;
    state.mouse.y = e.clientY - rect.top;
    state.mouse.clicked = true;
  });
  window.addEventListener('mouseup', () => { state.mouse.down = false; });

  /** Thrust vector from WASD / arrows, plus one-shot actions since the last take(). */
  state.take = function take() {
    let ax = 0;
    let ay = 0;
    if (keys.has('a') || keys.has('ArrowLeft')) ax -= 1;
    if (keys.has('d') || keys.has('ArrowRight')) ax += 1;
    if (keys.has('w') || keys.has('ArrowUp')) ay -= 1;
    if (keys.has('s') || keys.has('ArrowDown')) ay += 1;
    const actions = state.actions;
    state.actions = 0;
    const clicked = state.mouse.clicked;
    state.mouse.clicked = false;
    return { ax, ay, actions, clicked };
  };
  return state;
}
