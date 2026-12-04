// Tuning constants for Starlight Salvage. One job: every number the game balances on.
export const STEP = 1 / 60;
export const WORLD = { width: 2600, height: 1800 };
export const QUOTA = 600; // credits of salvage needed to complete the mission
export const STORM_SECONDS = 480; // 8 minutes until the solar storm hits
export const SCAN_RANGE = 340; // ship must be this close to scan a body
export const HARVEST_RANGE = 90; // extra reach beyond a body's radius to harvest
export const DOCK_RANGE = 120; // distance from Haven Ring to dock
export const REFUEL_RANGE = 150; // distance from the station to refuel
export const DEPOT_RANGE = 80; // distance from a fuel depot to refuel
export const SHIP = {
  accel: 320,
  maxSpeed: 360,
  drag: 0.45, // velocity damping per second
  radius: 14,
  fuelMax: 100,
  hullMax: 100,
  fuelDrain: 3.0, // fuel per second of thrust
  thrustParticles: 3,
};
export const HARVEST_COOLDOWN = 1.2; // seconds between harvest ticks
export const SCAN_COOLDOWN = 0.4;
export const SCAN_BONUS = 20; // credits for a first scan of a body
export const COLORS = {
  bg: '#050914',
  hudPanel: 'rgba(8, 18, 38, 0.72)',
  hudBorder: 'rgba(120, 180, 255, 0.35)',
  text: '#dfeaff',
  dim: '#8fa8cc',
  accent: '#ffd166',
  fuel: '#3ddc97',
  hull: '#ff6b6b',
  credits: '#ffd166',
};
