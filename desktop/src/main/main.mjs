// Sydify for Windows: the main process. It opens the window (its own title bar), the mini player and the tray
// icon, talks to YouTube Music (yt.mjs), keeps the library (store.mjs), streams songs to the window through the
// sydaudio: protocol (in pieces, as SydTube on Android does) and saves downloads.
import { app, BrowserWindow, ipcMain, protocol, shell, Tray, Menu, nativeImage, dialog, Notification, net, screen } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import * as realYt from './yt.mjs';
import * as poTokens from './potoken.mjs';
import * as demo from './demo.mjs';
import * as store from './store.mjs';
import * as lyricsCache from './lyricscache.mjs';
import * as updates from './updates.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Demo mode (SYD_DEMO=1): made-up music and silent audio instead of YouTube, for screenshots
const DEMO = !!process.env.SYD_DEMO;
const yt = DEMO
  ? {
      init: async () => ({ signedIn: false }),
      status: () => ({ signedIn: false }),
      signIn: async () => ({ signedIn: false }),
      signOut: async () => ({ signedIn: false }),
      home: async () => demo.home(),
      search: async (q) => demo.search(q),
      suggestions: async () => [],
      album: async (id) => demo.album(id),
      artist: async (id) => demo.artist(id),
      playlist: async (id) => demo.playlist(id),
      upNext: async (id) => demo.upNext(id),
      library: async () => null,
      plainLyrics: async () => null,
      timedLyrics: async () => null,
      stream: async (id) => ({ client: 'demo', mime: 'audio/wav', bitrate: 64000, length: demo.silentWav(id).length, loudnessDb: null }),
      forgetStream: () => {}
    }
  : realYt;
const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');
const ASSETS = path.join(ROOT, 'assets');
const CHUNK = 1024 * 1024 * 2; // YouTube slows down or cuts off one long request: ask for 2 MB at a time

app.setAppUserModelId('com.sydtube.sydify');
if (process.env.SYD_USERDATA) app.setPath('userData', process.env.SYD_USERDATA);
// Demo mode keeps its made-up songs out of your real library
else if (process.env.SYD_DEMO) app.setPath('userData', path.join(app.getPath('appData'), 'Sydify Demo'));
protocol.registerSchemesAsPrivileged([
  { scheme: 'sydaudio', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;
let mini = null;
let tray = null;
let quitting = false;
let nowPlaying = null;

function iconPath(name) {
  return path.join(ASSETS, name);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    frame: false,
    backgroundColor: '#0B0D14',
    show: false,
    icon: iconPath('icon.png'),
    title: 'Sydify',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  win.loadFile(path.join(RENDERER, 'index.html'));
  win.once('ready-to-show', () => {
    if (!process.argv.includes('--hidden')) win.show();
  });
  win.on('enter-full-screen', () => win.webContents.send('win:fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('win:fullscreen', false));
  win.on('maximize', () => win.webContents.send('win:maximized', true));
  win.on('unmaximize', () => win.webContents.send('win:maximized', false));
  win.on('close', (e) => {
    if (!quitting && store.get().settings.closeToTray) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    win = null;
    poTokens.close(); // or its hidden window would keep the app open
  });
  // Links open in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (process.env.SYD_SELFTEST) selfTest();
  if (process.env.SYD_SHOTS) screenshots(process.env.SYD_SHOTS);
}

// Screenshot mode (SYD_DEMO=1 SYD_SHOTS=<folder>): opens each screen with the demo music and saves a PNG of it
function screenshots(out) {
  win.setSize(1440, 900);
  win.center();
  const run = (js) => win.webContents.executeJavaScript(js, true);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name, w = win) => fs.writeFileSync(path.join(out, name), (await w.webContents.capturePage()).toPNG());
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(3500);
      await run(`(async () => { const h = App.cache.home || (App.cache.home = await syd.yt.home()); Player.playList(h.sections[0].items, 0, 'demo:quick', 'Quick picks'); })()`);
      await wait(2500);
      await run(`Player.seek(84)`);
      await wait(2500);
      await run(`App.go('home')`);
      await wait(2500);
      await shot('desktop-home.png');
      await run(`App.go('album', App.cache.home.sections[2].items[0].id)`);
      await wait(2500);
      await shot('desktop-album.png');
      await run(`App.openMix(App.cache.home.sections[1].items[0])`);
      await wait(3000);
      await shot('desktop-mix.png');
      await run(`App.go('artist', App.cache.home.sections[4].items[0].id)`);
      await wait(2500);
      await shot('desktop-artist.png');
      await run(`App.search('night')`);
      await wait(2500);
      await shot('desktop-search.png');
      await run(`App.go('nowplaying')`);
      await wait(3000);
      await shot('desktop-nowplaying.png');
      await run(`App.go('home')`);
      createMini();
      await wait(3000);
      await shot('desktop-mini.png', mini);
    } catch (e) {
      console.log('[shots] failed', e.message);
    }
    quitting = true;
    app.quit();
  });
}

// Development check (SYD_SELFTEST=1): logs the page's errors, searches, plays a song, saves screenshots, then quits
function selfTest() {
  const out = process.env.SYD_SELFTEST_DIR || ROOT;
  win.webContents.on('console-message', (e) => {
    const level = e.level ?? e.params?.level;
    if (level === 'error' || level === 'warning' || level >= 2) console.log('[page]', e.message ?? e.params?.message);
  });
  win.webContents.on('render-process-gone', (_e, d) => console.log('[gone]', d.reason));
  const run = (js) => win.webContents.executeJavaScript(js, true);
  const shot = async (name) => fs.writeFileSync(path.join(out, name), (await win.webContents.capturePage()).toPNG());
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(9000);
      await shot('shot-home.png');
      console.log('[test] home sections:', await run(`document.querySelectorAll('#view section').length`));
      await run(`App.openMix(App.cache.home.sections.flatMap((s) => s.items).find((i) => i.kind === 'song'))`);
      await wait(6000);
      await shot('shot-mix.png');
      console.log('[test] mix songs:', await run(`document.querySelectorAll('#view tr.song').length`));
      await run(`window.__ev2 = []; ['play','playing','pause','waiting','error'].forEach(n => Player.audio.addEventListener(n, () => __ev2.push(n + '@' + (performance.now() / 1000).toFixed(1))));`);
      const t0 = await run(`(performance.now() / 1000).toFixed(1)`);
      await run(`document.querySelector('#view .play-big').click()`);
      await wait(14000);
      console.log('[test] clicked at', t0, 'events', await run(`JSON.stringify(__ev2)`), 'perr', await run(`Player.error`));
      console.log('[test] big button while playing:', await run(`document.querySelector('#view .play-big').getAttribute('aria-label') + ' / paused=' + Player.audio.paused + ' / source=' + Player.source`));
      await shot('shot-mix-playing.png');
      await run(`document.querySelector('#view .play-big').click()`);
      await wait(1000);
      console.log('[test] big button after pausing:', await run(`document.querySelector('#view .play-big').getAttribute('aria-label') + ' / paused=' + Player.audio.paused`));
      await run(`App.search('Daft Punk Get Lucky')`);
      await wait(7000);
      await shot('shot-results.png');
      console.log('[test] result songs:', await run(`document.querySelectorAll('#view tr.song').length`));
      await run(`document.querySelector('#view tr.song') && document.querySelector('#view tr.song').click()`);
      await wait(9000);
      console.log('[test] playing:', await run(`JSON.stringify({ t: Player.audio.currentTime, paused: Player.audio.paused, err: Player.error, src: Player.audio.src.slice(0, 40), ready: Player.audio.readyState })`));
      await run(`window.__ev = []; ['pause','play','waiting','stalled','error','seeking','seeked','ended','canplay'].forEach(n => Player.audio.addEventListener(n, () => __ev.push(n + '@' + Player.audio.currentTime.toFixed(1))));`);
      await run(`isFinite(Player.audio.duration) && Player.seek(Player.audio.duration * 0.6)`);
      await wait(6000);
      console.log('[test] after seek:', await run(`JSON.stringify({ t: Player.audio.currentTime, d: Player.audio.duration, paused: Player.audio.paused, err: Player.audio.error && Player.audio.error.message, perr: Player.error, ev: __ev })`));
      await shot('shot-playing.png');
      const fsState = () => run(`(() => { const l = document.querySelector('.lyr'); const t = l ? l.innerText : ''; return JSON.stringify({ fs: App.fullscreen, route: App.route().name, lyricLines: l ? l.children.length : null, lyricsError: /couldn't|could not/i.test(t), panel: !document.getElementById('nowpanel').hidden }); })()`);
      await run(`App.go('home')`);
      await wait(4000);
      await shot('shot-panel.png');
      console.log('[test] panel on home:', await fsState(), await run(`(() => { const b = document.querySelector('.panel-lyrics-lines'); return b ? 'panel lyrics lines: ' + b.children.length + (/couldn't/i.test(b.innerText) ? ' (error)' : '') : 'no lyrics box'; })()`));
      await run(`App.toggleFullScreen()`);
      await wait(4000);
      console.log('[test] full screen 1:', await fsState());
      await shot('shot-nowplaying.png');
      await run(`App.toggleFullScreen()`);
      await wait(2500);
      console.log('[test] full screen off:', await fsState());
      await run(`App.toggleFullScreen()`);
      await wait(3000);
      console.log('[test] full screen 2 (cached lyrics):', await fsState());
      await run(`App.toggleFullScreen()`);
      await wait(2500);
      console.log('[test] full screen off 2:', await fsState());
      await run(`App.go('nowplaying')`);
      await wait(2000);
      await run(`App.toggleLyrics()`);
      await wait(3000);
      console.log('[test] lyrics view:', await run(`(() => { const b = document.querySelector('.lyv .lyr'); return JSON.stringify({ route: App.route().name, lines: b ? b.querySelectorAll('.ly-line').length : null, now: (document.querySelector('.lyv .ly-line.now') || {}).textContent || null, art: getComputedStyle(document.querySelector('.lyv') || document.body).getPropertyValue('--art') }); })()`));
      await shot('shot-lyrics.png');
      await run(`App.toggleLyrics()`);
      await wait(1000);
      const first = await run(`(App.cache.home && App.cache.home.sections.flatMap(s => s.items).find(i => i.kind === 'album') || {}).id || ''`);
      if (first) { await run(`App.go('album', ${JSON.stringify(first)})`); await wait(6000); await shot('shot-album.png'); }
      await run(`App.go('artist', 'UClYV6hHlupm_S_ObS1W-DYw')`);
      await wait(6000);
      await shot('shot-artist.png');
      await run(`App.go('settings')`);
      await wait(1500);
      await shot('shot-settings.png');
      await run(`document.getElementById('app-menu').click()`);
      await wait(600);
      await shot('shot-menu.png');
      console.log('[test] menu items:', await run(`[...document.querySelectorAll('#menu button')].map((b) => b.textContent).join(' | ')`));
      await run(`[...document.querySelectorAll('#menu button')].find((b) => b.textContent === 'About Sydify').click()`);
      await wait(1200);
      await run(`[...document.querySelectorAll('.about .links a')].find((a) => a.textContent === 'Open-source licenses').click()`);
      await wait(400);
      await shot('shot-about.png');
      console.log('[test] about:', await run(`document.querySelector('.about .ver').textContent + ' / licenses: ' + document.querySelectorAll('.about .licenses div').length`));
      await run(`document.querySelector('.about .x').click()`);
      await wait(300);
      await run(`App.download(Player.current())`);
      await wait(20000);
      await run(`App.go('downloads')`);
      await wait(2500);
      await shot('shot-downloads.png');
      console.log('[test] downloads:', JSON.stringify(store.get().downloads.map((d) => ({ t: d.title, size: d.size, ok: fs.existsSync(d.file) }))));
      await run(`App.toggleLike(Player.current())`);
      await wait(800);
      await run(`App.go('library')`);
      await wait(2500);
      await shot('shot-library.png');
      createMini();
      await wait(3000);
      fs.writeFileSync(path.join(out, 'shot-mini.png'), (await mini.webContents.capturePage()).toPNG());
    } catch (e) {
      console.log('[test] failed', e.message);
    }
    quitting = true;
    app.quit();
  });
}

// The mini player is taller while the song has lyrics in time: two lines of them under the song
let nowLyric = null; // { videoId, has, now, next }
const miniHeight = () => (nowLyric?.has ? 272 : 220);

function fitMini() {
  if (!mini) return;
  const b = mini.getBounds();
  const want = miniHeight();
  if (b.height !== want) mini.setBounds({ x: b.x, y: b.y + b.height - want, width: b.width, height: want }); // grows upwards
}

function createMini() {
  if (mini) {
    mini.show();
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  mini = new BrowserWindow({
    width: 380,
    height: miniHeight(),
    x: area.x + area.width - 400,
    y: area.y + area.height - miniHeight() - 20,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    backgroundColor: '#151925',
    icon: iconPath('icon.png'),
    title: 'Sydify mini player',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true }
  });
  mini.setAlwaysOnTop(true, 'floating');
  mini.loadFile(path.join(RENDERER, 'mini.html'));
  win?.webContents.send('mini:opened');
  mini.on('closed', () => {
    mini = null;
    win?.webContents.send('mini:closed');
  });
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(iconPath('tray.png')));
  tray.setToolTip('Sydify');
  updateTrayMenu();
  tray.on('click', showMain);
}

function updateTrayMenu() {
  if (!tray) return;
  const playing = nowPlaying?.playing;
  const title = nowPlaying?.title ? `${nowPlaying.title}${nowPlaying.artist ? ' · ' + nowPlaying.artist : ''}` : 'Nothing playing';
  tray.setToolTip(nowPlaying?.title ? `Sydify\n${title}`.slice(0, 120) : 'Sydify');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: title.slice(0, 60), enabled: false },
      { type: 'separator' },
      { label: playing ? 'Pause' : 'Play', click: () => sendCommand('toggle') },
      { label: 'Next', click: () => sendCommand('next') },
      { label: 'Previous', click: () => sendCommand('prev') },
      { type: 'separator' },
      { label: 'Show Sydify', click: showMain },
      { label: 'Mini player', click: createMini },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit(); } }
    ])
  );
}

function showMain() {
  if (!win) createWindow();
  win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
}

function sendCommand(cmd, arg) {
  win?.webContents.send('player:command', cmd, arg);
}

// region Audio protocol

function rangeOf(req, total) {
  const h = req.headers.get('range');
  const m = h && /bytes=(\d*)-(\d*)/.exec(h);
  if (!m) return null;
  let start = m[1] === '' ? 0 : parseInt(m[1], 10);
  let end = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1);
  if (m[1] === '' && m[2] !== '') {
    start = Math.max(0, total - parseInt(m[2], 10));
    end = total - 1;
  }
  return { start, end };
}

function downloadedFile(videoId) {
  const d = store.get().downloads.find((x) => x.videoId === videoId);
  return d && d.file && fs.existsSync(d.file) ? d : null;
}

async function serveFile(req, d) {
  const total = fs.statSync(d.file).size;
  const r = rangeOf(req, total) || { start: 0, end: total - 1 };
  const body = Readable.toWeb(fs.createReadStream(d.file, { start: r.start, end: r.end }));
  return new Response(body, {
    status: req.headers.get('range') ? 206 : 200,
    headers: {
      'Content-Type': d.mime || 'audio/mp4',
      'Content-Length': String(r.end - r.start + 1),
      'Content-Range': `bytes ${r.start}-${r.end}/${total}`,
      'Accept-Ranges': 'bytes'
    }
  });
}

function chunkStream(videoId, start, end) {
  let pos = start;
  let retried = false;
  return new ReadableStream({
    async pull(controller) {
      if (pos > end) {
        controller.close();
        return;
      }
      const to = Math.min(end, pos + CHUNK - 1);
      try {
        let s = await yt.stream(videoId, store.get().settings.streamQuality);
        let r = await fetch(s.url, { headers: { Range: `bytes=${pos}-${to}`, 'User-Agent': s.userAgent } });
        if ((r.status === 403 || r.status === 410) && !retried) {
          // The link expired: ask YouTube for a new one, once
          retried = true;
          yt.forgetStream(videoId);
          s = await yt.stream(videoId, store.get().settings.streamQuality);
          r = await fetch(s.url, { headers: { Range: `bytes=${pos}-${to}`, 'User-Agent': s.userAgent } });
        }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const buf = new Uint8Array(await r.arrayBuffer());
        pos += buf.byteLength;
        controller.enqueue(buf);
        if (!buf.byteLength) controller.close();
      } catch (e) {
        controller.error(e);
      }
    }
  });
}

async function handleAudio(req) {
  const url = new URL(req.url);
  const videoId = url.pathname.replace(/^\//, '') || url.hostname;
  const id = decodeURIComponent(videoId.split('/').pop());
  if (DEMO) {
    const buf = demo.silentWav(id);
    const r = rangeOf(req, buf.length) || { start: 0, end: buf.length - 1 };
    return new Response(buf.subarray(r.start, r.end + 1), {
      status: req.headers.get('range') ? 206 : 200,
      headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(r.end - r.start + 1), 'Content-Range': `bytes ${r.start}-${r.end}/${buf.length}`, 'Accept-Ranges': 'bytes' }
    });
  }
  const local = downloadedFile(id);
  if (local) return serveFile(req, local);
  let s;
  try {
    s = await yt.stream(id, store.get().settings.streamQuality);
  } catch (e) {
    return new Response(e.message, { status: e.code === 'SIGNIN' ? 401 : 404 });
  }
  const total = s.length;
  const r = rangeOf(req, total) || { start: 0, end: total - 1 };
  return new Response(chunkStream(id, r.start, r.end), {
    status: req.headers.get('range') ? 206 : 200,
    headers: {
      'Content-Type': s.mime.split(';')[0],
      'Content-Length': String(r.end - r.start + 1),
      'Content-Range': `bytes ${r.start}-${r.end}/${total}`,
      'Accept-Ranges': 'bytes'
    }
  });
}

// endregion

// region Downloads

const downloading = new Map(); // videoId -> { song, received, total, cancel }

function downloadDir() {
  const s = store.get().settings;
  return s.downloadDir || path.join(app.getPath('music'), 'Sydify');
}

function safeName(s) {
  return String(s || 'song').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'song';
}

function sendDownloads() {
  win?.webContents.send('dl:update', {
    active: [...downloading.values()].map((d) => ({ song: d.song, received: d.received, total: d.total })),
    saved: store.get().downloads
  });
}

async function startDownload(song) {
  const videoId = song.videoId || song.id;
  if (downloading.has(videoId) || downloadedFile(videoId)) return;
  const job = { song: store.slim(song), received: 0, total: 0, cancelled: false };
  downloading.set(videoId, job);
  sendDownloads();
  let tmp = null;
  try {
    yt.forgetStream(videoId);
    const s = await yt.stream(videoId, store.get().settings.downloadQuality, true);
    job.total = s.length;
    const dir = downloadDir();
    fs.mkdirSync(dir, { recursive: true });
    const ext = s.mime.includes('mp4') ? 'm4a' : 'webm';
    const artist = (song.artists || []).map((a) => a.name).join(', ');
    const file = path.join(dir, safeName(`${artist ? artist + ' - ' : ''}${song.title}`) + '.' + ext);
    tmp = file + '.part';
    const out = fs.createWriteStream(tmp);
    let pos = 0;
    let lastSent = 0;
    while (pos < s.length) {
      if (job.cancelled) throw new Error('cancelled');
      const to = Math.min(s.length - 1, pos + CHUNK - 1);
      const r = await fetch(s.url, { headers: { Range: `bytes=${pos}-${to}`, 'User-Agent': s.userAgent } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length) break;
      await new Promise((res, rej) => out.write(buf, (e) => (e ? rej(e) : res())));
      pos += buf.length;
      job.received = pos;
      if (Date.now() - lastSent > 250) {
        lastSent = Date.now();
        sendDownloads();
      }
    }
    await new Promise((res) => out.end(res));
    fs.renameSync(tmp, file);
    store.get().downloads.unshift({ ...job.song, file, size: pos, mime: s.mime.split(';')[0], added: Date.now() });
    store.save();
    lyrics(job.song).catch(() => {}); // kept with the download, for listening offline
  } catch (e) {
    if (e.message !== 'cancelled') win?.webContents.send('toast', `Could not download "${song.title}": ${e.message}`);
    if (tmp) {
      try {
        fs.unlinkSync(tmp);
      } catch {}
    }
  } finally {
    downloading.delete(videoId);
    sendDownloads();
  }
}

// endregion

// region Lyrics and music-video skips

// A song's lyrics, from this PC's lyrics cache when it has them (lyricscache.mjs), otherwise asked for in this order:
//   1. LRCLIB's exact match (title, artist, album and length), when it is in time with the song
//   2. YouTube Music's own timed lyrics (yt.timedLyrics)
//   3. LRCLIB's search, only versions within 3 seconds of the song's length (another version's times don't fit)
//   4. words without times: LRCLIB's, then YouTube Music's
// Returns { synced: LRC text } or { lines } (timed), { text } (words only) or null (none), each with its source.
// Throws when nothing could be asked (offline): the window then offers to try again, and nothing is kept.
async function lyrics(song) {
  if (DEMO) return demo.lyrics(song);
  const id = song.videoId || song.id;
  const stored = id ? lyricsCache.get(id) : undefined;
  if (stored !== undefined) return stored;
  const { value, failed } = await findLyrics(song, id);
  if (value == null && failed) throw new Error("Couldn't reach the lyrics services");
  if (id) lyricsCache.set(id, value, new Set(store.get().downloads.map((d) => d.videoId)));
  return value;
}

async function findLyrics(song, id) {
  let failed = false;
  const artist = (song.artists || [])[0]?.name || '';
  const title = song.title.replace(/\s*[([].*?(feat|ft\.|with|official|lyric|video|audio|remaster).*?[)\]]/gi, '').trim();
  const seconds = song.seconds || 0;
  const headers = { 'User-Agent': 'Sydify 1.1.0 (https://github.com/lycakim/musicly)' };
  const lrclib = async (what, q) => {
    try {
      const r = await net.fetch(`https://lrclib.net/api/${what}?${q}`, { headers });
      if (!r.ok) {
        if (r.status !== 404) failed = true;
        return null;
      }
      return await r.json();
    } catch {
      failed = true;
      return null;
    }
  };
  let plain = null;

  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (song.album?.name) q.set('album_name', song.album.name);
  if (seconds) q.set('duration', String(seconds));
  const exact = await lrclib('get', q);
  if (exact?.syncedLyrics) return { value: { synced: exact.syncedLyrics, source: 'LRCLIB' } };
  if (exact?.plainLyrics) plain = { text: exact.plainLyrics, source: 'LRCLIB' };

  if (id) {
    try {
      const timed = await yt.timedLyrics(id);
      if (timed?.lines?.length) return { value: { lines: timed.lines, source: 'YouTube Music' } };
    } catch {
      failed = true;
    }
  }

  const found = (await lrclib('search', new URLSearchParams({ track_name: title, artist_name: artist }))) || [];
  const off = (x) => (seconds && x.duration ? Math.abs(x.duration - seconds) : 0);
  const fits = (Array.isArray(found) ? found : []).filter((x) => off(x) <= 3)
    .sort((a, b) => (!!b.syncedLyrics - !!a.syncedLyrics) || off(a) - off(b));
  if (fits[0]?.syncedLyrics) return { value: { synced: fits[0].syncedLyrics, source: 'LRCLIB' } };
  if (!plain && fits[0]?.plainLyrics) plain = { text: fits[0].plainLyrics, source: 'LRCLIB' };
  if (plain) return { value: plain };

  const p = id ? await yt.plainLyrics(id) : null;
  if (p?.text) return { value: { text: p.text, source: p.source || 'YouTube Music' } };
  return { value: null, failed };
}

// The main colour of a song's artwork, darkened to sit behind light text (the lyrics card and the lyrics view).
// Worked out here: the artwork's servers don't allow the window to read the picture's pixels.
const artColors = new Map(); // url -> Promise<'#rrggbb' | null>

function artColor(url) {
  url = String(url || '');
  if (!/^(https:|data:image\/)/.test(url)) return null;
  if (!artColors.has(url)) {
    if (artColors.size > 300) artColors.delete(artColors.keys().next().value);
    artColors.set(url, readArtColor(url).catch(() => null));
  }
  return artColors.get(url);
}

async function readArtColor(url) {
  if (url.startsWith('data:image/svg')) {
    // Demo covers are drawn: their background colour
    const svg = decodeURIComponent(url.slice(url.indexOf(',') + 1));
    const m = /fill="(#[0-9a-f]{6})"/i.exec(svg);
    return m ? readable(parseInt(m[1].slice(1, 3), 16), parseInt(m[1].slice(3, 5), 16), parseInt(m[1].slice(5, 7), 16)) : null;
  }
  let img;
  if (url.startsWith('data:')) img = nativeImage.createFromDataURL(url);
  else {
    const r = await net.fetch(url);
    if (!r.ok) return null;
    img = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer()));
  }
  if (img.isEmpty()) return null;
  const px = img.resize({ width: 24, height: 24, quality: 'good' }).toBitmap(); // BGRA
  // Average weighted by how colourful each pixel is, so a grey or black border doesn't win over the picture
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const B = px[i], G = px[i + 1], R = px[i + 2];
    const sat = Math.max(R, G, B) - Math.min(R, G, B);
    const weight = 1 + sat * sat;
    r += R * weight; g += G * weight; b += B * weight; w += weight;
  }
  return w ? readable(r / w, g / w, b / w) : null;
}

// The same hue, dark and not too loud: white lyrics stay easy to read on it
function readable(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let hue = 0;
  if (d) {
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  hue = (hue * 60 + 360) % 360;
  const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const S = Math.min(0.55, sat), L = Math.min(0.34, Math.max(0.22, l * 0.6));
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = L - c / 2;
  const [R, G, B] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + hex(R) + hex(G) + hex(B);
}

async function skipSegments(videoId) {
  if (DEMO) return [];
  try {
    const r = await net.fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${encodeURIComponent('["music_offtopic"]')}`);
    if (!r.ok) return [];
    const list = await r.json();
    return list.map((s) => s.segment);
  } catch {
    return [];
  }
}

// endregion

let markYtReady;
const ytReady = new Promise((res) => (markYtReady = res));

function handle(name, fn) {
  const needsYt = name.startsWith('yt:') || name === 'player:prepare';
  ipcMain.handle(name, async (_e, ...args) => {
    try {
      if (needsYt) await ytReady;
      return { ok: true, value: await fn(...args) };
    } catch (e) {
      return { ok: false, code: e.code || 'ERROR', message: e.message || String(e) };
    }
  });
}

function registerIpc() {
  handle('win:minimize', () => BrowserWindow.getFocusedWindow()?.minimize());
  handle('win:maximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
  handle('win:close', () => BrowserWindow.getFocusedWindow()?.close());
  handle('win:isMaximized', () => win?.isMaximized());
  handle('win:setFullScreen', (on) => {
    if (win) win.setFullScreen(!!on);
    return win?.isFullScreen();
  });
  handle('app:version', () => app.getVersion());
  handle('update:status', () => ({ ...updates.status(), version: updates.status().version, current: app.getVersion(), enabled: canUpdate() && store.get().settings.autoUpdate !== false, available: canUpdate() }));
  handle('update:check', async () => {
    if (!canUpdate()) return { state: 'unavailable' };
    return updates.check();
  });
  handle('update:install', () => {
    quitting = true;
    return updates.install();
  });
  handle('app:quit', () => {
    quitting = true;
    app.quit();
  });
  handle('open:external', (url) => {
    if (/^https:\/\/(www\.)?(google\.com\/device|github\.com\/devsyd11\/sydify|github\.com\/lycakim\/musicly|lrclib\.net|sponsor\.ajay\.app)/.test(url)) shell.openExternal(url);
  });

  handle('yt:status', () => yt.status());
  handle('yt:signIn', () => yt.signIn());
  handle('yt:signOut', () => yt.signOut());
  handle('yt:home', () => yt.home());
  handle('yt:search', (q) => {
    store.addSearch(q);
    return yt.search(q);
  });
  handle('yt:suggestions', (q) => yt.suggestions(q));
  handle('yt:album', (id) => yt.album(id));
  handle('yt:artist', (id) => yt.artist(id));
  handle('yt:playlist', (id) => yt.playlist(id));
  handle('yt:upNext', (id) => yt.upNext(id));
  handle('yt:library', () => yt.library());
  handle('yt:lyrics', (song) => lyrics(song));
  handle('yt:artColor', (url) => artColor(url));
  handle('yt:skips', (id) => skipSegments(id));
  handle('player:prepare', async (videoId) => {
    if (downloadedFile(videoId)) return { local: true };
    const s = await yt.stream(videoId, store.get().settings.streamQuality);
    return { client: s.client, mime: s.mime, bitrate: s.bitrate, loudnessDb: s.loudnessDb };
  });
  handle('player:state', (state) => {
    const changed = state.videoId !== nowPlaying?.videoId;
    nowPlaying = state;
    mini?.webContents.send('player:state', state);
    updateTrayMenu();
    if (changed && state.title && store.get().settings.songPopup && Notification.isSupported() && !win?.isFocused()) {
      new Notification({ title: state.title, body: state.artist || '', silent: true }).show();
    }
  });
  handle('mini:open', () => {
    createMini();
    win?.hide();
  });
  handle('mini:close', () => {
    mini?.close();
    showMain();
  });
  handle('mini:command', (cmd, arg) => {
    if (cmd === 'expand') {
      mini?.close();
      showMain();
      return;
    }
    sendCommand(cmd, arg);
  });
  handle('mini:ready', () => nowPlaying);
  // The line being sung, from the main window (the mini player shows it under the song)
  handle('player:lyric', (l) => {
    nowLyric = l;
    mini?.webContents.send('player:lyric', l);
    fitMini();
  });
  handle('mini:lyric', () => nowLyric);

  handle('store:get', () => store.get());
  handle('store:setSetting', (key, value) => {
    store.get().settings[key] = value;
    store.save();
    if (key === 'startWithWindows') app.setLoginItemSettings({ openAtLogin: !!value, args: ['--hidden'] });
    if (key === 'autoUpdate' && canUpdate()) updates.schedule(!!value);
    return store.get().settings;
  });
  handle('store:toggleLike', (song) => store.toggleLike(song));
  handle('store:addRecent', (song) => store.addRecent(song));
  handle('store:clearSearches', () => {
    store.get().recentSearches = [];
    store.save();
  });
  handle('store:createPlaylist', (name) => store.createPlaylist(name));
  handle('store:addToPlaylist', (id, song) => store.addToPlaylist(id, song));
  handle('store:removeFromPlaylist', (id, videoId) => store.removeFromPlaylist(id, videoId));
  handle('store:renamePlaylist', (id, name) => store.renamePlaylist(id, name));
  handle('store:deletePlaylist', (id) => store.deletePlaylist(id));
  handle('store:saveQueue', (q) => {
    store.get().queue = q;
    store.save();
  });

  handle('dl:start', (song) => {
    startDownload(song);
  });
  handle('dl:cancel', (videoId) => {
    const j = downloading.get(videoId);
    if (j) j.cancelled = true;
  });
  handle('dl:remove', (videoId) => {
    const s = store.get();
    const d = s.downloads.find((x) => x.videoId === videoId);
    if (d?.file) {
      try {
        fs.unlinkSync(d.file);
      } catch {}
    }
    s.downloads = s.downloads.filter((x) => x.videoId !== videoId);
    store.save();
    sendDownloads();
  });
  handle('dl:list', () => ({ active: [...downloading.values()].map((d) => ({ song: d.song, received: d.received, total: d.total })), saved: store.get().downloads, dir: downloadDir() }));
  handle('dl:openFolder', () => {
    fs.mkdirSync(downloadDir(), { recursive: true });
    shell.openPath(downloadDir());
  });
  handle('dl:chooseFolder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: downloadDir() });
    if (!r.canceled && r.filePaths[0]) {
      store.get().settings.downloadDir = r.filePaths[0];
      store.save();
    }
    return downloadDir();
  });
}

app.on('second-instance', showMain);

// The app was called SydTube Music before: on Sydify's first start, bring over its library and sign-in
function migrateFromSydTubeMusic(ud) {
  if (process.env.SYD_USERDATA) return;
  const old = path.join(app.getPath('appData'), 'SydTube Music');
  try {
    if (fs.existsSync(path.join(ud, 'library.json')) || !fs.existsSync(path.join(old, 'library.json'))) return;
    fs.mkdirSync(ud, { recursive: true });
    for (const f of ['library.json', 'youtube-credentials.json']) {
      if (fs.existsSync(path.join(old, f))) fs.copyFileSync(path.join(old, f), path.join(ud, f));
    }
  } catch {}
}

// Updates come only to the installed app, not when running from source, in demo mode or in a test
function canUpdate() {
  return app.isPackaged && !DEMO && !process.env.SYD_SELFTEST && !process.env.SYD_SHOTS;
}

app.whenReady().then(async () => {
  const ud = app.getPath('userData');
  migrateFromSydTubeMusic(ud);
  store.load(ud);
  lyricsCache.load(ud);
  protocol.handle('sydaudio', handleAudio);
  registerIpc();
  createWindow();
  createTray();
  if (canUpdate()) {
    updates.start({ notify: (s) => win?.webContents.send('update:state', s), enabled: store.get().settings.autoUpdate !== false });
  }
  try {
    if (!DEMO) realYt.setPoTokens(poTokens);
    await yt.init(ud, (auth) => win?.webContents.send('yt:auth', auth));
    markYtReady();
    win?.webContents.send('yt:ready', yt.status());
  } catch (e) {
    markYtReady();
    win?.webContents.send('yt:ready', { error: e.message });
  }
});

app.on('before-quit', () => {
  quitting = true;
  poTokens.close();
  store.flush();
});

app.on('window-all-closed', () => {
  if (quitting || !store.get().settings.closeToTray) app.quit();
});
