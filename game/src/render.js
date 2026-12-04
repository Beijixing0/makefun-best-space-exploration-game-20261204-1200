// All canvas drawing: the star system, the ship, the HUD, the log, the minimap
// and the title / paused / win / game-over screens. No game rules live here.
import { WORLD, QUOTA, SHIP, SCAN_RANGE, HARVEST_RANGE, DOCK_RANGE, COLORS } from './config.js';
import { KIND_STATION, KIND_PLANET, KIND_SITE, KIND_DEPOT } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_OVER = 'over';

/** Tiny deterministic hash from a string, for per-body surface detail. */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function pseudo(i, salt) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = {
    width: 0,
    height: 0,
    dpr: 1,
    cam: { x: 0, y: 0 },
  };

  renderer.resize = function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.dpr = dpr;
    renderer.width = canvas.clientWidth || window.innerWidth;
    renderer.height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(renderer.width * dpr);
    canvas.height = Math.round(renderer.height * dpr);
  };

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function bar(x, y, w, h, frac, color, label, text) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = color;
    const fw = Math.max(0, Math.min(1, frac)) * (w - 2);
    if (fw > 0) { rr(x + 1, y + 1, fw, h - 2, 3); ctx.fill(); }
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.lineWidth = 1;
    rr(x, y, w, h, 4); ctx.stroke();
    ctx.fillStyle = COLORS.text;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y - 9);
    ctx.textAlign = 'right';
    ctx.fillText(text, x + w, y - 9);
  }

  function drawPlanet(b, time, showLabel) {
    const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.1, b.x, b.y, b.r);
    g.addColorStop(0, b.color);
    g.addColorStop(1, b.color2);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    // Atmosphere glow.
    ctx.strokeStyle = b.color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 3, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    // Surface detail: craters and bands, fixed per body.
    const salt = hash(b.id) * 100;
    ctx.save();
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 9; i += 1) {
      const a = pseudo(i, salt) * Math.PI * 2;
      const d = pseudo(i + 40, salt) * b.r * 0.75;
      const cr = b.r * (0.06 + pseudo(i + 80, salt) * 0.1);
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, cr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (let i = 0; i < 3; i += 1) {
      const yy = b.y - b.r * 0.5 + i * b.r * 0.5;
      ctx.fillRect(b.x - b.r, yy, b.r * 2, b.r * 0.08);
    }
    if (b.id === 'ember') {
      ctx.strokeStyle = 'rgba(255, 220, 90, 0.85)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i += 1) {
        const a = pseudo(i + 9, salt) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (0.3 + i * 0.15), a, a + 1.1);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Name label (hidden when it would sit under the top HUD band).
    if (showLabel) {
    ctx.fillStyle = COLORS.text;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(b.name, b.x, b.y + b.r + 8);
    if (b.scanned && b.units > 0) {
      ctx.fillStyle = COLORS.accent;
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(`${b.resource} · ${b.units} left`, b.x, b.y + b.r + 26);
    } else if (b.scanned && b.units === 0) {
      ctx.fillStyle = COLORS.dim;
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('depleted', b.x, b.y + b.r + 26);
    } else {
      ctx.fillStyle = COLORS.dim;
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('unscanned', b.x, b.y + b.r + 26);
    }
    }
  }

  function drawStation(b, time, showLabel) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.sin(time * 0.2) * 0.05);
    ctx.strokeStyle = '#7fd4ff';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#3d7ea6';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, b.r - 12, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + time * 0.05;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a) * (b.r - 4), Math.sin(a) * (b.r - 4));
      ctx.stroke();
    }
    ctx.fillStyle = '#cfeeff';
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
    const blink = Math.sin(time * 4) > 0;
    ctx.fillStyle = blink ? '#ffd166' : '#8a6d2f';
    ctx.beginPath(); ctx.arc(b.r, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (showLabel) {
    ctx.fillStyle = COLORS.text;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('Haven Ring — home', b.x, b.y + b.r + 8);
    ctx.fillStyle = COLORS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('dock with E · refuel · repair', b.x, b.y + b.r + 26);
    }
  }

  function drawSite(b, time, showLabel) {
    if (b.id === 'anomaly') {
      const pulse = 1 + Math.sin(time * 2.4) * 0.12;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(time * 0.4);
      ctx.scale(pulse, pulse);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, b.r * 1.6);
      g.addColorStop(0, 'rgba(183,140,255,0.55)');
      g.addColorStop(1, 'rgba(183,140,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d9c2ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        const x = Math.cos(a) * b.r * 0.7;
        const y = Math.sin(a) * b.r * 0.7;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = '#efe6ff';
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      // Wreck of the Meridian: a broken freighter hull.
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(-0.5);
      ctx.fillStyle = '#8a7a52';
      ctx.beginPath();
      ctx.moveTo(-34, -10); ctx.lineTo(10, -14); ctx.lineTo(34, -6); ctx.lineTo(30, 8); ctx.lineTo(-20, 12); ctx.lineTo(-38, 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c8b98a';
      ctx.fillRect(-30, -14, 16, 6);
      ctx.strokeStyle = 'rgba(255, 200, 90, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(10, -14); ctx.lineTo(16, 6); ctx.stroke();
      ctx.restore();
    }
    if (showLabel) {
    ctx.fillStyle = COLORS.text;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(b.name, b.x, b.y + b.r + 8);
    ctx.fillStyle = b.scanned ? COLORS.accent : COLORS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(b.scanned ? `${b.resource} · ${b.units} left` : 'unscanned', b.x, b.y + b.r + 26);
    }
  }

  function drawDepot(b, time, showLabel) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(time * 0.3);
    ctx.strokeStyle = '#3ddc97';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      const x = Math.cos(a) * b.r;
      const y = Math.sin(a) * b.r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#3ddc97';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (showLabel) {
    ctx.fillStyle = COLORS.text;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(b.name, b.x, b.y + b.r + 6);
    ctx.fillStyle = COLORS.dim;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('fuel', b.x, b.y + b.r + 22);
    }
  }

  function drawShip(state) {
    const s = state.ship;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    if (s.thrusting) {
      const flick = 14 + Math.random() * 10;
      ctx.fillStyle = 'rgba(255, 179, 71, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-12, 5); ctx.lineTo(-12 - flick, 0); ctx.lineTo(-12, -5);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#e8f1ff';
    ctx.beginPath();
    ctx.moveTo(20, 0); ctx.lineTo(-12, 11); ctx.lineTo(-6, 0); ctx.lineTo(-12, -11);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5d7ea6';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(4, 0, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3ddc97';
    ctx.fillRect(-10, -8, 5, 3);
    ctx.fillRect(-10, 5, 5, 3);
    ctx.restore();
  }

  function drawMinimap(state) {
    const w = 200;
    const h = 138;
    const x = renderer.width - w - 16;
    const y = renderer.height - h - 16;
    const sx = w / WORLD.width;
    const sy = h / WORLD.height;
    ctx.fillStyle = COLORS.hudPanel;
    rr(x, y, w, h, 8); ctx.fill();
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.lineWidth = 1;
    rr(x, y, w, h, 8); ctx.stroke();
    ctx.fillStyle = COLORS.dim;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('CHART', x + 8, y + 6);
    for (const b of state.bodies) {
      ctx.fillStyle = b.color;
      if (b.kind === KIND_STATION) {
        ctx.fillRect(x + b.x * sx - 3, y + b.y * sy - 3, 6, 6);
      } else {
        ctx.beginPath();
        ctx.arc(x + b.x * sx, y + b.y * sy, b.kind === KIND_PLANET ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const s = state.ship;
    ctx.fillStyle = '#ffffff';
    ctx.save();
    ctx.translate(x + s.x * sx, y + s.y * sy);
    ctx.rotate(s.angle);
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, 4); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill();
    ctx.restore();
    // Viewport rectangle.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(x + renderer.cam.x * sx, y + renderer.cam.y * sy, renderer.width * sx, renderer.height * sy);
  }

  function drawHud(state, screen) {
    const W = renderer.width;
    const H = renderer.height;
    // Top-left status panel.
    const px = 16;
    const py = 16;
    ctx.fillStyle = COLORS.hudPanel;
    rr(px - 8, py - 8, 248, 108, 10); ctx.fill();
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.lineWidth = 1;
    rr(px - 8, py - 8, 248, 108, 10); ctx.stroke();
    bar(px, py + 16, 200, 12, state.ship.fuel / SHIP.fuelMax, COLORS.fuel, 'FUEL', `${Math.round(state.ship.fuel)}%`);
    bar(px, py + 46, 200, 12, state.ship.hull / SHIP.hullMax, COLORS.hull, 'HULL', `${Math.round(state.ship.hull)}%`);
    ctx.fillStyle = COLORS.text;
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Credits  ${state.credits} / ${QUOTA}`, px, py + 76);
    ctx.fillStyle = COLORS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`Cargo ${state.cargo} units`, px, py + 94);
    // Top-centre storm timer + quota progress.
    const tw = 300;
    const tx = (W - tw) / 2;
    ctx.fillStyle = COLORS.hudPanel;
    rr(tx, 8, tw, 52, 10); ctx.fill();
    ctx.strokeStyle = state.timer < 60 ? 'rgba(255,107,107,0.8)' : COLORS.hudBorder;
    rr(tx, 8, tw, 52, 10); ctx.stroke();
    const mm = Math.floor(state.timer / 60);
    const ss = Math.floor(state.timer % 60).toString().padStart(2, '0');
    ctx.fillStyle = state.timer < 60 ? '#ff9a9a' : COLORS.text;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SOLAR STORM  ${mm}:${ss}`, W / 2, 26);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(tx + 16, 40, tw - 32, 8, 4); ctx.fill();
    ctx.fillStyle = COLORS.credits;
    const qw = Math.max(0, Math.min(1, state.credits / QUOTA)) * (tw - 34);
    if (qw > 0) { rr(tx + 17, 41, qw, 6, 3); ctx.fill(); }
    // Discovery log, right side.
    const lw = 292;
    const lx = W - lw - 16;
    const ly = 76;
    const entries = state.log.slice(-6);
    const lh = 30 + entries.length * 19;
    ctx.fillStyle = COLORS.hudPanel;
    rr(lx, ly, lw, lh, 10); ctx.fill();
    ctx.strokeStyle = COLORS.hudBorder;
    rr(lx, ly, lw, lh, 10); ctx.stroke();
    ctx.fillStyle = COLORS.accent;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('DISCOVERY LOG', lx + 12, ly + 9);
    ctx.font = '12px system-ui, sans-serif';
    entries.forEach((line, i) => {
      ctx.fillStyle = i === entries.length - 1 ? COLORS.text : COLORS.dim;
      ctx.fillText(`› ${line}`, lx + 12, ly + 30 + i * 19, lw - 24);
    });
    // Bottom-left controls hint.
    ctx.fillStyle = 'rgba(8, 18, 38, 0.6)';
    rr(8, H - 34, 560, 26, 8); ctx.fill();
    ctx.fillStyle = COLORS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('WASD / arrows thrust · click scan or set marker · Space harvest · E dock · P pause · M mute', 16, H - 21);
    drawMinimap(state);
    // Discovery banner.
    if (state.banner) {
      const b = state.banner;
      const a = b.t < 0.3 ? b.t / 0.3 : b.t > b.dur - 0.6 ? Math.max(0, (b.dur - b.t) / 0.6) : 1;
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(8, 18, 38, 0.85)';
      const bw = 460;
      rr((W - bw) / 2, 76, bw, 64, 10); ctx.fill();
      ctx.strokeStyle = COLORS.accent;
      rr((W - bw) / 2, 76, bw, 64, 10); ctx.stroke();
      ctx.fillStyle = COLORS.accent;
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.title, W / 2, 96);
      ctx.fillStyle = COLORS.text;
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText(b.sub, W / 2, 122);
      ctx.globalAlpha = 1;
    }
    // Context prompts near the ship (screen space, above the ship).
    if (screen === SCREEN_PLAY && !state.docked) {
      const s = state.ship;
      const sx = s.x - renderer.cam.x;
      const sy = s.y - renderer.cam.y;
      let prompt = null;
      const station = state.bodies[0];
      if (Math.hypot(s.x - station.x, s.y - station.y) < DOCK_RANGE) prompt = 'Press E to dock';
      else {
        let near = null;
        let nd = Infinity;
        for (const bb of state.bodies) {
          if (bb.kind !== KIND_PLANET && bb.kind !== KIND_SITE) continue;
          const d = Math.hypot(s.x - bb.x, s.y - bb.y);
          if (d < nd) { nd = d; near = bb; }
        }
        if (near && nd < near.r + HARVEST_RANGE) {
          prompt = near.scanned ? (near.units > 0 ? 'Press Space to harvest' : 'Depleted') : 'Click to scan';
        } else if (near && nd < SCAN_RANGE + near.r) {
          prompt = `Click to scan ${near.name}`;
        }
      }
      if (prompt) {
        ctx.font = '600 13px system-ui, sans-serif';
        const pw = ctx.measureText(prompt).width + 20;
        ctx.fillStyle = 'rgba(8, 18, 38, 0.85)';
        rr(sx - pw / 2, sy - 52, pw, 26, 8); ctx.fill();
        ctx.strokeStyle = COLORS.hudBorder;
        rr(sx - pw / 2, sy - 52, pw, 26, 8); ctx.stroke();
        ctx.fillStyle = COLORS.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(prompt, sx, sy - 39);
      }
    }
  }

  function overlayPanel(title, lines, accent) {
    const W = renderer.width;
    const H = renderer.height;
    ctx.fillStyle = 'rgba(3, 6, 16, 0.72)';
    ctx.fillRect(0, 0, W, H);
    const bw = 620;
    const bh = 150 + lines.length * 26;
    const bx = (W - bw) / 2;
    const by = (H - bh) / 2;
    ctx.fillStyle = 'rgba(10, 20, 44, 0.95)';
    rr(bx, by, bw, bh, 14); ctx.fill();
    ctx.strokeStyle = accent || COLORS.hudBorder;
    ctx.lineWidth = 1.5;
    rr(bx, by, bw, bh, 14); ctx.stroke();
    ctx.fillStyle = accent || COLORS.text;
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(title, W / 2, by + 26);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = COLORS.text;
    lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, by + 84 + i * 26);
    });
    return { bx, by, bw, bh };
  }

  renderer.draw = function draw(state, screen, extra) {
    const W = renderer.width;
    const H = renderer.height;
    ctx.setTransform(renderer.dpr, 0, 0, renderer.dpr, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    // Camera follows the ship, clamped to the system. On the title screen the
    // camera slowly tours the system instead, so the backdrop shows more than
    // the starting corner.
    const s = state.ship;
    if (screen === SCREEN_TITLE) {
      const tx = WORLD.width / 2 + Math.cos(state.time * 0.07) * 520;
      const ty = WORLD.height / 2 + Math.sin(state.time * 0.05) * 320;
      renderer.cam.x = Math.max(0, Math.min(WORLD.width - W, tx - W / 2));
      renderer.cam.y = Math.max(0, Math.min(WORLD.height - H, ty - H / 2));
    } else {
      renderer.cam.x = Math.max(0, Math.min(WORLD.width - W, s.x - W / 2));
      renderer.cam.y = Math.max(0, Math.min(WORLD.height - H, s.y - H / 2));
    }
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    ctx.save();
    ctx.translate(-renderer.cam.x + shakeX, -renderer.cam.y + shakeY);
    // Nebulas.
    for (const n of state.nebulas) {
      const g = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
      g.addColorStop(0, n.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
    }
    // Stars (two parallax layers drift slightly with the camera).
    for (const st of state.stars) {
      const px = st.layer === 0 ? st.x - renderer.cam.x * 0.12 : st.x;
      const py = st.layer === 0 ? st.y - renderer.cam.y * 0.12 : st.y;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(st.tw));
      ctx.globalAlpha = tw;
      ctx.fillStyle = st.r > 1.4 ? '#cfe4ff' : '#ffffff';
      ctx.beginPath(); ctx.arc(px, py, st.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // System edge.
    ctx.strokeStyle = 'rgba(120, 180, 255, 0.25)';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, WORLD.width - 8, WORLD.height - 8);
    ctx.setLineDash([]);
    // Scan rings.
    for (const r of state.rings) {
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.strokeStyle = '#7fd4ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Bodies, asteroids, ship, particles. Labels are hidden when they would
    // sit under the top HUD band or off the bottom of the screen.
    for (const b of state.bodies) {
      const labelY = b.y + b.r + 26 - renderer.cam.y;
      const showLabel = labelY > 120 && labelY < renderer.height - 24;
      if (b.kind === KIND_PLANET) drawPlanet(b, state.time, showLabel);
      else if (b.kind === KIND_STATION) drawStation(b, state.time, showLabel);
      else if (b.kind === KIND_SITE) drawSite(b, state.time, showLabel);
      else if (b.kind === KIND_DEPOT) drawDepot(b, state.time, showLabel);
    }
    for (const a of state.asteroids) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.fillStyle = '#6d7686';
      ctx.strokeStyle = '#3a4150';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < a.verts.length; i += 1) {
        const ang = (i / a.verts.length) * Math.PI * 2;
        const rr2 = a.r * a.verts[i];
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr2, Math.sin(ang) * rr2);
        else ctx.lineTo(Math.cos(ang) * rr2, Math.sin(ang) * rr2);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.arc(-a.r * 0.25, -a.r * 0.2, a.r * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // Nav marker.
    if (state.nav) {
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.7)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(state.nav.x, state.nav.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      ctx.translate(state.nav.x, state.nav.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = COLORS.accent;
      ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
    }
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawShip(state);
    ctx.restore();

    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_WIN || screen === SCREEN_OVER) drawHud(state, screen);

    if (screen === SCREEN_TITLE) {
      overlayPanel('STARLIGHT SALVAGE', [
        'Year 2187. The salvage ship Kestrel drifts at the edge of the charted system.',
        'A solar storm is coming in 8 minutes. Scavenge 600 credits of salvage,',
        'then make it home to Haven Ring before the storm hits.',
        '',
        'WASD / arrows — thrust    ·    Click — scan a body or set a nav marker',
        'Space — harvest    ·    E — dock    ·    P — pause    ·    M — mute',
      ], COLORS.accent);
    } else if (screen === SCREEN_PAUSED) {
      overlayPanel('PAUSED', ['Press P or Space to keep flying.'], COLORS.dim);
    } else if (screen === SCREEN_WIN) {
      overlayPanel('MISSION COMPLETE', [
        `Delivered ${state.credits} credits of salvage to Haven Ring.`,
        `Hull ${Math.round(state.ship.hull)}% · Fuel ${Math.round(state.ship.fuel)}% · ${Math.max(0, Math.round(state.timer))}s to spare.`,
        '',
        'Press R to fly again.',
      ], COLORS.fuel);
    } else if (screen === SCREEN_OVER) {
      overlayPanel('MISSION FAILED', [
        state.overReason || 'The mission is over.',
        `Salvage delivered: ${state.credits} / ${QUOTA} credits.`,
        '',
        'Press R to try again.',
      ], COLORS.hull);
    }
  };
  return renderer;
}
