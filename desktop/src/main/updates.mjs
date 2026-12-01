// Automatic updates: Sydify checks its GitHub releases (lycakim/musicly) on start and every few hours, downloads a newer
// version in the background, and installs it when the user restarts or quits. Uses electron-updater with the GitHub
// release's latest.yml, which the release workflow attaches next to the installer.
import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;
const EVERY = 4 * 60 * 60 * 1000;

let send = () => {};
let timer = null;
let state = { state: 'idle' };

function set(next) {
  state = { ...state, ...next };
  send(state);
}

export function status() {
  return state;
}

export function start({ notify, enabled }) {
  send = notify;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = null;
  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => set({ state: 'latest', checkedAt: Date.now() }));
  autoUpdater.on('update-available', (info) => set({ state: 'downloading', version: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => set({ state: 'ready', version: info.version }));
  autoUpdater.on('error', (e) => set({ state: 'error', message: String(e?.message || e).split('\n')[0].slice(0, 160) }));
  if (enabled) schedule(true);
}

export function schedule(on) {
  clearInterval(timer);
  timer = null;
  if (!on) return;
  setTimeout(() => check().catch(() => {}), 15000);
  timer = setInterval(() => check().catch(() => {}), EVERY);
}

export async function check() {
  if (state.state === 'downloading' || state.state === 'ready') return state;
  await autoUpdater.checkForUpdates();
  return state;
}

// Restart into the new version
export function install() {
  if (state.state !== 'ready') return false;
  autoUpdater.quitAndInstall(false, true);
  return true;
}
