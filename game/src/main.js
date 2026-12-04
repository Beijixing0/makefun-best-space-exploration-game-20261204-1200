// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. Screens: title, play,
// paused, mission complete, game over.
//
// ?seed=N fixes the star system. ?shot=start|play|discover|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { STEP, SCAN_RANGE, HARVEST_RANGE } from './config.js';
import { createWorld, EVENT_SCAN, EVENT_HARVEST, EVENT_HIT, EVENT_DOCK, EVENT_WIN, EVENT_OVER } from './world.js';
import { createInput } from './ship.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_WIN, SCREEN_OVER } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const startBtn = document.getElementById('startBtn');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

renderer.resize();
window.addEventListener('resize', () => renderer.resize());

function showStartButton(show) {
  startBtn.style.display = show ? 'block' : 'none';
}

function runShot(name) {
  const scene = stageShot(name, world);
  showStartButton(name === 'start');
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const ACTION = input.ACTION;
  let screen = SCREEN_TITLE;
  let muted = false;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.ensure();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    showStartButton(false);
    announce('Playing. Salvage 600 credits, then dock at Haven Ring before the storm.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    if (won) audio.win();
    announce(won
      ? `Mission complete. ${world.state.credits} credits delivered.`
      : `Mission failed. ${world.state.overReason}`);
  }

  /** A canvas click: scan/harvest a body under the cursor, else set a nav marker. */
  function handleClick() {
    audio.ensure();
    if (screen === SCREEN_TITLE) { startGame(); return; }
    if (screen !== SCREEN_PLAY) return;
    const state = world.state;
    const wx = input.mouse.x + renderer.cam.x;
    const wy = input.mouse.y + renderer.cam.y;
    state.nav = { x: wx, y: wy };
    let clicked = null;
    let cd = Infinity;
    for (const b of state.bodies) {
      const d = Math.hypot(wx - b.x, wy - b.y);
      if (d < cd) { cd = d; clicked = b; }
    }
    if (!clicked) return;
    const shipD = Math.hypot(state.ship.x - clicked.x, state.ship.y - clicked.y);
    if (cd > clicked.r + 40) return; // clicked open space: nav marker only
    if (clicked.kind === 'planet' || clicked.kind === 'site') {
      if (shipD > SCAN_RANGE + clicked.r) {
        state.nav = { x: clicked.x, y: clicked.y };
        return;
      }
      if (!clicked.scanned) {
        world.step(0, { ax: 0, ay: 0, scan: true }, false);
      } else if (shipD < clicked.r + HARVEST_RANGE) {
        world.step(0, { ax: 0, ay: 0, harvest: true }, false);
      }
    } else {
      state.nav = { x: clicked.x, y: clicked.y };
    }
  }

  function handleActions(frame) {
    const actions = frame.actions;
    if (actions & ACTION.mute) {
      muted = !muted;
      audio.setMuted(muted);
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION.restart && (screen === SCREEN_WIN || screen === SCREEN_OVER)) startGame();
    if (actions & ACTION.confirm && screen === SCREEN_TITLE) startGame();
    else if (actions & ACTION.pause && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    } else if (actions & (ACTION.pause | ACTION.confirm) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION.dock && screen === SCREEN_PLAY) frame.dock = true;
    if (actions & ACTION.harvest && screen === SCREEN_PLAY) frame.harvest = true;
    if (frame.clicked) handleClick();
  }

  function step(frame) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { ax: 0, ay: 0 }, true);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, frame, false);
    audio.setThrust(!!world.state.ship.thrusting);
    if (events & EVENT_SCAN) audio.ping();
    if (events & EVENT_HARVEST) audio.chime();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const inputFrame = input.take();
    inputFrame.scan = false;
    inputFrame.harvest = false;
    inputFrame.dock = false;
    handleActions(inputFrame);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let guard = 0;
      while (accumulator >= STEP && guard < 20 && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(inputFrame);
        accumulator -= STEP;
        guard += 1;
        // One-shot actions fire on the first step only.
        inputFrame.harvest = false;
        inputFrame.dock = false;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen);
  }

  startBtn.addEventListener('click', () => {
    audio.ensure();
    startGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    }
  });

  showStartButton(true);
  announce('Starlight Salvage. Press Space or click Start to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
