// The app: navigation with back and forward, the sidebar, the player bar, the search box with suggestions, sign-in,
// window buttons and keyboard shortcuts.
'use strict';

const App = {
  data: { settings: {}, liked: [], playlists: [], recentSearches: [], recent: [], downloads: [] },
  cache: {},
  state: {},
  signedIn: false,
  downloadDir: '',
  history: [],
  index: -1,
  onDownloads: null,

  async refreshData() {
    this.data = await syd.store.get();
    this.likedSet = new Set(this.data.liked.map((s) => s.videoId));
    this.dlSet = new Set(this.data.downloads.map((s) => s.videoId));
    renderSidebar();
    return this.data;
  },
  isLiked(s) {
    return !!s && this.likedSet?.has(s.videoId || s.id);
  },
  isDownloaded(s) {
    return !!s && this.dlSet?.has(s.videoId || s.id);
  },
  async toggleLike(s) {
    const now = await syd.store.toggleLike(s);
    await this.refreshData();
    toast(now ? 'Added to Liked songs' : 'Removed from Liked songs');
    renderPlayerBar();
    Player.emit();
    if (this.route()?.name === 'liked') this.reload();
  },
  download(s, quiet) {
    if (this.isDownloaded(s)) return;
    syd.dl.start(s);
    if (!quiet) toast(`Downloading "${s.title}"`);
  },

  // region Navigation
  route() {
    return this.history[this.index];
  },
  go(name, arg) {
    const cur = this.route();
    if (cur && cur.name === name && cur.arg === arg) return this.reload();
    this.history = this.history.slice(0, this.index + 1);
    this.history.push({ name, arg, scroll: 0 });
    this.index = this.history.length - 1;
    this.state = {};
    show();
  },
  open(it) {
    if (it.kind === 'album') this.go('album', it.id);
    else if (it.kind === 'artist') this.go('artist', it.id);
    else if (it.kind === 'playlist') this.go('playlist', it.id);
    else if (it.kind === 'song') this.openMix(it);
  },
  openMix(song) {
    const id = song.videoId || song.id;
    this.mixSeeds = this.mixSeeds || {};
    this.mixSeeds[id] = song;
    this.go('mix', id);
  },
  async saveAsPlaylist(name, tracks) {
    const p = await syd.store.createPlaylist(name);
    for (const t of tracks) await syd.store.addToPlaylist(p.id, t);
    await this.refreshData();
    toast(`Saved to Your playlists as "${name}"`);
  },
  async playCollection(it) {
    try {
      const d = it.kind === 'album' ? await syd.yt.album(it.id) : await syd.yt.playlist(it.id);
      if (d.tracks?.length) Player.playList(d.tracks, 0);
    } catch (e) {
      toast(e.message);
    }
  },
  search(q) {
    q = String(q || '').trim();
    if (!q) return this.go('search');
    document.getElementById('search').value = q;
    this.go('results', q);
  },
  back() {
    if (this.index > 0) {
      this.route().scroll = view.scrollTop;
      this.index--;
      show(true);
    }
  },
  forward() {
    if (this.index < this.history.length - 1) {
      this.route().scroll = view.scrollTop;
      this.index++;
      show(true);
    }
  },
  reload() {
    const keep = view.scrollTop;
    show(false, keep);
  },
  // endregion

  // region Now playing: the screen, full screen and the right panel
  fullscreen: false,
  toggleNowPlaying() {
    if (this.route()?.name === 'nowplaying') this.closeNowPlaying();
    else this.go('nowplaying');
  },
  closeNowPlaying() {
    if (this.fullscreen) syd.win.setFullScreen(false);
    if (this.route()?.name === 'nowplaying') {
      if (this.index > 0) this.back();
      else this.go('home');
    }
  },
  toggleLyrics() {
    if (this.route()?.name === 'lyrics') this.closeLyrics();
    else this.go('lyrics');
  },
  closeLyrics() {
    if (this.fullscreen) syd.win.setFullScreen(false);
    if (this.route()?.name === 'lyrics') {
      if (this.index > 0) this.back();
      else this.go('home');
    }
  },
  toggleFullScreen() {
    if (this.fullscreen) {
      if (this.route()?.name === 'lyrics') this.closeLyrics();
      else this.closeNowPlaying();
    } else {
      // The lyrics view stays the lyrics view, full screen; anything else becomes Now playing
      if (!['nowplaying', 'lyrics'].includes(this.route()?.name)) this.go('nowplaying');
      syd.win.setFullScreen(true);
    }
  },
  // The colour of a song's artwork, darkened for light text (null until known, or for no artwork)
  artColor(url) {
    if (!url) return Promise.resolve(null);
    this.artColors = this.artColors || new Map();
    if (!this.artColors.has(url)) this.artColors.set(url, syd.yt.artColor(url).catch(() => null));
    return this.artColors.get(url);
  },
  setFullScreenState(on) {
    this.fullscreen = !!on;
    document.body.classList.toggle('fullscreen', this.fullscreen);
    pb.fullBtn.replaceChildren(icon(this.fullscreen ? 'collapse' : 'expand'));
    pb.fullBtn.setAttribute('aria-label', this.fullscreen ? 'Exit full screen' : 'Full screen');
    pb.fullBtn.title = this.fullscreen ? 'Exit full screen (Esc)' : 'Full screen (F11)';
    pb.fullBtn.classList.toggle('on', this.fullscreen);
    renderPanel();
  },
  togglePanel() {
    const on = this.data.settings.nowPanel === false;
    this.data.settings.nowPanel = on;
    syd.store.setSetting('nowPanel', on).catch(() => {});
    renderPanel();
  },
  // endregion

  markPlaying() {
    const id = Player.current()?.videoId;
    const playing = !Player.audio.paused;
    document.querySelectorAll('tr.song').forEach((tr) => {
      const on = tr.dataset.vid === id;
      tr.classList.toggle('playing', on);
      const num = tr.querySelector('.num');
      if (!num) return;
      const eq = num.querySelector('.eq');
      if (on && !eq) {
        num.querySelector('.numtxt').hidden = true;
        num.appendChild(h('span.eq' + (playing ? '' : '.paused'), { 'aria-label': 'Playing' }, h('i'), h('i'), h('i')));
      } else if (!on && eq) {
        eq.remove();
        num.querySelector('.numtxt').hidden = false;
      } else if (on && eq) {
        num.classList.toggle('paused', !playing);
      }
    });
    document.querySelectorAll('.qtile').forEach((t) => t.classList.toggle('playing', t.dataset.vid === id));
  },

  // region Playlists
  async newPlaylist(song) {
    const name = await prompt('New playlist', 'Name', 'My playlist #' + (this.data.playlists.length + 1));
    if (!name) return;
    const p = await syd.store.createPlaylist(name);
    if (song) await syd.store.addToPlaylist(p.id, song);
    await this.refreshData();
    toast(song ? `Added to ${name}` : `Created ${name}`);
    if (!song) this.go('local', p.id);
  },
  async renamePlaylist(p) {
    const name = await prompt('Rename playlist', 'Name', p.name);
    if (!name) return;
    await syd.store.renamePlaylist(p.id, name);
    await this.refreshData();
    this.reload();
  },
  async deletePlaylist(p) {
    const ok = await confirmBox('Delete playlist?', `"${p.name}" will be removed from this PC. The songs stay on YouTube Music.`, 'Delete');
    if (!ok) return;
    await syd.store.deletePlaylist(p.id);
    await this.refreshData();
    this.go('library');
  },
  // endregion

  // region Sign-in
  askSignIn(fromPlayback) {
    if (document.querySelector('.signin-dialog')) return;
    const modal = document.getElementById('modal');
    const codeEl = h('span.code', '…');
    const linkBtn = h('button.btn.mint', { on: { click: () => syd.openExternal(this.signinUrl || 'https://www.google.com/device') } }, 'Open google.com/device', icon('external'));
    const copyBtn = h('button.btn', { on: { click: () => { navigator.clipboard.writeText(codeEl.textContent); toast('Code copied'); } } }, icon('copy'), 'Copy');
    const status = h('div.waiting', h('div.spinner'), 'Getting a code from Google…');
    const close = () => { modal.hidden = true; modal.replaceChildren(); };
    const dlg = h('div.dialog.signin-dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'signin-title' },
      h('button.icon-btn.x', { 'aria-label': 'Close', on: { click: close } }, icon('close')),
      h('div', { style: { flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: '16px' } },
        h('h2#signin-title', fromPlayback ? 'YouTube wants you to sign in' : 'Sign in to YouTube Music'),
        h('p', fromPlayback
          ? 'YouTube asked this connection to "sign in to confirm you\'re not a bot" before it plays songs. Signing in with your Google account answers that. Your password never goes through Sydify.'
          : 'Bring your YouTube Music library to Sydify. Your password never goes through Sydify.'),
        h('button.btn', { style: { alignSelf: 'flex-start' }, on: { click: close } }, 'Not now')),
      h('ol.steps',
        h('li.step', h('span.n', '1'), h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, h('b', 'Open this page on your PC or phone'), linkBtn)),
        h('li.step', h('span.n', '2'), h('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '10px' } }, h('b', 'Enter this code'), h('div.codebox', codeEl, copyBtn))),
        h('li', status)));
    modal.replaceChildren(dlg);
    modal.hidden = false;
    this.signinCode = (url, code) => {
      this.signinUrl = url;
      codeEl.textContent = code;
      status.replaceChildren(h('div.spinner'), 'Waiting for you to approve');
    };
    this.signinDone = () => {
      close();
      toast('Signed in to YouTube Music');
    };
    syd.yt.signIn().then((st) => {
      this.signedIn = !!st.signedIn;
      renderAccount();
      if (this.signedIn) {
        this.signinDone?.();
        if (fromPlayback && Player.current()) Player.jump(Player.pos);
      }
    }).catch((e) => {
      status.replaceChildren(h('span.pb-error', 'Sign-in failed: ' + e.message));
    });
  },
  async signOut() {
    const ok = await confirmBox('Sign out?', 'Your liked songs, playlists and downloads on this PC stay.', 'Sign out');
    if (!ok) return;
    const st = await syd.yt.signOut();
    this.signedIn = !!st.signedIn;
    renderAccount();
    this.reload();
  }
  // endregion
};

const view = document.getElementById('view');

async function show(restoring, keepScroll) {
  closeMenu();
  const r = App.route();
  if (!r) return;
  App.onDownloads = null;
  renderSidebar();
  updateNavButtons();
  renderPanel();
  const fn = Views[r.name];
  view.replaceChildren(loading());
  const my = (show.n = (show.n || 0) + 1);
  try {
    const el = await fn(r.arg);
    if (my !== show.n) return;
    view.replaceChildren(el);
    view.scrollTop = restoring ? r.scroll || 0 : keepScroll || 0;
    App.markPlaying();
  } catch (e) {
    if (my !== show.n) return;
    view.replaceChildren(errorBox(e, () => App.reload()));
  }
}

function updateNavButtons() {
  document.getElementById('nav-back').disabled = App.index <= 0;
  document.getElementById('nav-fwd').disabled = App.index >= App.history.length - 1;
}

// region Sidebar

function renderSidebar() {
  const nav = document.getElementById('sidebar');
  const r = App.route() || {};
  const link = (name, label, ic) => h('button.navlink' + (r.name === name || (name === 'search' && r.name === 'results') ? '.on' : ''), { on: { click: () => App.go(name) } }, icon(ic), label);
  const item = (name, arg, title, sub, tile) => h('button.side-item' + (r.name === name && (arg == null || r.arg === arg) ? '.on' : ''), { on: { click: () => App.go(name, arg) } },
    tile, h('div', { style: { minWidth: '0', display: 'flex', flexDirection: 'column', gap: '2px' } }, h('span.t', title), h('span.s', sub)));
  const likedTile = h('span.tile', { style: { background: '#3DDBB4', color: '#04221B' } }, icon('heart', true));
  nav.replaceChildren(
    link('home', 'Home', 'home'),
    link('search', 'Search', 'search'),
    link('library', 'Your library', 'library'),
    link('downloads', 'Downloads', 'download'),
    h('div.side-sep'),
    h('div.side-head', h('span', 'YOUR PLAYLISTS'), h('button', { 'aria-label': 'New playlist', title: 'New playlist', on: { click: () => App.newPlaylist() } }, icon('plus'))),
    h('div.side-lists',
      item('liked', undefined, 'Liked songs', `Playlist · ${songs(App.data.liked.length)}`, likedTile),
      App.data.playlists.map((p) => {
        const t = p.tracks[0]?.thumb;
        const tile = h('span.tile', { style: { background: colorFor(p.name) } }, t ? h('img', { src: t, alt: '', referrerpolicy: 'no-referrer' }) : icon('music'));
        return item('local', p.id, p.name, `Playlist · ${songs(p.tracks.length)}`, tile);
      })),
    link('settings', 'Settings', 'settings'));
}

// endregion

// region Player bar

const bar = document.getElementById('playerbar');
let seeking = false;
const pb = {};

function buildPlayerBar() {
  pb.art = h('button.art', { 'aria-label': 'Open now playing', on: { click: () => App.go('nowplaying') } });
  pb.title = h('span.tt', { on: { click: () => App.go('nowplaying') } });
  pb.artist = h('span.ta');
  pb.like = h('button.icon-btn.sm', { 'aria-label': 'Like', on: { click: () => { const s = Player.current(); if (s) App.toggleLike(s); } } });
  pb.shuffle = h('button.ctl.dim', { 'aria-label': 'Shuffle', title: 'Shuffle', on: { click: () => Player.setShuffle(!Player.shuffle) } }, icon('shuffle'));
  pb.prev = h('button.ctl', { 'aria-label': 'Previous', title: 'Previous (Ctrl+Left)', on: { click: () => Player.prev() } }, skipIcon(-1));
  pb.play = h('button.ctl.play', { 'aria-label': 'Play', title: 'Play (Space)', on: { click: () => Player.toggle() } }, playIcon());
  pb.next = h('button.ctl', { 'aria-label': 'Next', title: 'Next (Ctrl+Right)', on: { click: () => Player.next() } }, skipIcon(1));
  pb.repeat = h('button.ctl.dim', { 'aria-label': 'Repeat', title: 'Repeat', on: { click: () => Player.cycleRepeat() } }, icon('repeat'));
  pb.cur = h('span', '0:00');
  pb.dur = h('span', '0:00');
  pb.seek = h('input.range', { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Seek' });
  pb.seek.addEventListener('input', () => {
    seeking = true;
    const d = Player.audio.duration || Player.current()?.seconds || 0;
    pb.cur.textContent = fmt((pb.seek.value / 1000) * d);
    pb.seek.style.setProperty('--p', pb.seek.value / 10 + '%');
  });
  pb.seek.addEventListener('change', () => {
    const d = Player.audio.duration || 0;
    if (d) Player.seek((pb.seek.value / 1000) * d);
    seeking = false;
  });
  pb.vol = h('input.range.vol', { type: 'range', min: '0', max: '100', 'aria-label': 'Volume' });
  pb.vol.addEventListener('input', () => {
    Player.setVolume(pb.vol.value / 100);
    pb.vol.style.setProperty('--p', pb.vol.value + '%');
  });
  pb.mute = h('button.ctl.dim', { 'aria-label': 'Mute', on: { click: () => Player.toggleMute() } });
  pb.msg = h('span.pb-error');
  bar.replaceChildren(
    h('div.pb-left', pb.art, h('div.meta', pb.title, pb.artist, pb.msg), pb.like),
    h('div.pb-center', h('div.pb-controls', pb.shuffle, pb.prev, pb.play, pb.next, pb.repeat), h('div.seek', pb.cur, pb.seek, pb.dur)),
    h('div.pb-right',
      pb.panelBtn = h('button.ctl.dim', { 'aria-label': 'Now playing view', title: 'Now playing view', on: { click: () => App.togglePanel() } }, icon('panel')),
      pb.lyricsBtn = h('button.ctl.dim', { 'aria-label': 'Lyrics', title: 'Lyrics (Ctrl+L)', on: { click: () => App.toggleLyrics() } }, icon('lyrics')),
      h('button.ctl.dim', { 'aria-label': 'Queue', title: 'Up next', on: { click: () => App.toggleNowPlaying() } }, icon('queue')),
      pb.mute, pb.vol,
      h('button.ctl.dim', { 'aria-label': 'Mini player', title: 'Mini player', on: { click: () => syd.mini.open() } }, icon('mini')),
      pb.fullBtn = h('button.ctl.dim', { 'aria-label': 'Full screen', title: 'Full screen (F11)', on: { click: () => App.toggleFullScreen() } }, icon('expand'))));
}

let barSong = null;
function renderPlayerBar() {
  const s = Player.current();
  if (s?.videoId !== barSong) {
    barSong = s?.videoId;
    pb.art.replaceChildren(...(s ? art(s.thumb, s.title).childNodes : []));
    pb.art.style.background = s ? colorFor(s.title) : '#1A1E2B';
    pb.title.textContent = s ? s.title : 'Nothing playing';
    pb.artist.replaceChildren(s ? artistLinks(s.artists, cleanSub(s.subtitle)) : 'Pick something to play');
    document.title = s ? `${s.title} · ${artistNames(s)}` : 'Sydify';
  }
  const liked = s && App.isLiked(s);
  pb.like.replaceChildren(icon('heart', liked));
  pb.like.classList.toggle('on', !!liked);
  pb.like.hidden = !s;
  pb.like.setAttribute('aria-label', liked ? 'Remove from Liked songs' : 'Add to Liked songs');
  const playing = !Player.audio.paused;
  pb.play.replaceChildren(playing ? pauseIcon() : playIcon());
  pb.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  pb.shuffle.classList.toggle('on', Player.shuffle);
  pb.shuffle.classList.toggle('dim', !Player.shuffle);
  pb.repeat.classList.toggle('on', Player.repeat !== 'off');
  pb.repeat.classList.toggle('dim', Player.repeat === 'off');
  pb.repeat.replaceChildren(icon('repeat'), Player.repeat === 'one' ? h('span.one', '1') : '');
  pb.repeat.setAttribute('aria-label', 'Repeat: ' + Player.repeat);
  pb.mute.replaceChildren(icon(Player.muted || Player.volume === 0 ? 'mute' : 'volume'));
  if (document.activeElement !== pb.vol) {
    pb.vol.value = Math.round(Player.volume * 100);
    pb.vol.style.setProperty('--p', pb.vol.value + '%');
  }
  pb.msg.textContent = Player.error || '';
  pb.msg.hidden = !Player.error;
  updateTime();
  App.markPlaying();
}

function updateTime() {
  if (seeking) return;
  const a = Player.audio;
  const d = a.duration && isFinite(a.duration) ? a.duration : Player.current()?.seconds || 0;
  pb.cur.textContent = fmt(a.currentTime);
  pb.dur.textContent = fmt(d);
  const v = d ? Math.round((a.currentTime / d) * 1000) : 0;
  pb.seek.value = v;
  pb.seek.style.setProperty('--p', v / 10 + '%');
}

// endregion

// region Search box

const search = document.getElementById('search');
const suggest = document.getElementById('suggest');
let suggestTimer = null;
let suggestIdx = -1;

function hideSuggest() {
  suggest.hidden = true;
  suggestIdx = -1;
}

search.addEventListener('input', () => {
  clearTimeout(suggestTimer);
  const q = search.value.trim();
  if (!q) {
    hideSuggest();
    return;
  }
  suggestTimer = setTimeout(async () => {
    try {
      const list = await syd.yt.suggestions(q);
      if (search.value.trim() !== q) return;
      suggest.replaceChildren(...list.map((it) => it.kind === 'query'
        ? h('button.q', { on: { mousedown: (e) => { e.preventDefault(); hideSuggest(); App.search(it.text); search.blur(); } } }, icon('search'), it.text)
        : h('button', { on: { mousedown: (e) => { e.preventDefault(); hideSuggest(); search.blur(); App.open(it); } } }, art(it.thumb, it.title, null, it.kind === 'artist' ? 'user' : 'music'), h('div', { style: { minWidth: '0', display: 'flex', flexDirection: 'column' } }, h('span.tt', it.title), h('span.ta', cleanSub(it.subtitle) || it.kind)))));
      suggest.hidden = !list.length;
      suggestIdx = -1;
    } catch {}
  }, 180);
});
search.addEventListener('keydown', (e) => {
  const items = [...suggest.querySelectorAll('button')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (suggest.hidden || !items.length) return;
    e.preventDefault();
    suggestIdx = (suggestIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((b, i) => b.classList.toggle('active', i === suggestIdx));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (suggestIdx >= 0 && items[suggestIdx]) {
      items[suggestIdx].dispatchEvent(new MouseEvent('mousedown'));
      return;
    }
    hideSuggest();
    App.search(search.value);
    search.blur();
  } else if (e.key === 'Escape') {
    hideSuggest();
    search.blur();
  }
});
search.addEventListener('blur', () => setTimeout(hideSuggest, 120));
search.addEventListener('focus', () => { if (search.value.trim() && suggest.children.length) suggest.hidden = false; });

// endregion

// region About Sydify: version, links and the open-source licenses, tucked behind the menu

async function showAbout() {
  const modal = document.getElementById('modal');
  let version = '';
  try {
    version = await syd.app.version();
  } catch {}
  const close = () => { modal.hidden = true; modal.replaceChildren(); };
  const logo = h('div', { style: { width: '72px', height: '72px' } });
  logo.innerHTML = '<svg width="72" height="72" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="#3DDBB4"></circle><rect x="24" y="48" width="9" height="20" rx="4.5" fill="#04221B"></rect><rect x="38" y="34" width="9" height="34" rx="4.5" fill="#04221B"></rect><rect x="52" y="41" width="9" height="27" rx="4.5" fill="#04221B"></rect><rect x="66" y="27" width="9" height="41" rx="4.5" fill="#04221B"></rect></svg>';
  const licenses = h('div.licenses', { hidden: true },
    [['YouTube.js', 'MIT'], ['Electron', 'MIT'], ['Inter font', 'SIL Open Font License 1.1'], ['Space Grotesk font', 'SIL Open Font License 1.1'],
      ['Lyrics: LRCLIB', 'Community lyrics database'], ['Lyrics: YouTube Music', 'Timed lyrics from the songs\' own pages'], ['Music video skips: SponsorBlock', 'Data under CC BY-NC-SA 4.0']]
      .map(([name, lic]) => h('div', h('b', name), h('span', lic))),
    h('p.fine', { style: { margin: '4px 0 0' } }, 'The full license texts ship with the app.'));
  const toggle = h('a', { on: { click: () => { licenses.hidden = !licenses.hidden; toggle.textContent = licenses.hidden ? 'Open-source licenses' : 'Hide licenses'; } } }, 'Open-source licenses');
  modal.replaceChildren(h('div.dialog.small.about', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'about-title' },
    h('button.icon-btn.x', { 'aria-label': 'Close', on: { click: close } }, icon('close')),
    logo,
    h('h2#about-title', { style: { fontSize: '26px' } }, 'Sydify'),
    h('span.ver', `Version ${version || '1.1.0'} for Windows`),
    h('p', { style: { fontSize: '13px' } }, 'Music from YouTube Music. Part of SydTube.'),
    h('div.links',
      h('a', { on: { click: () => syd.openExternal('https://github.com/lycakim/musicly') } }, 'Source code'),
      toggle),
    licenses,
    h('p.fine', 'Sydify is not affiliated with or endorsed by YouTube or Google.')));
  modal.hidden = false;
  modal.onclick = (e) => { if (e.target === modal) close(); };
}

// endregion

// region Small dialogs

function prompt(title, label, value) {
  return new Promise((resolve) => {
    const modal = document.getElementById('modal');
    const input = h('input.text', { value: value || '', 'aria-label': label });
    const done = (v) => { modal.hidden = true; modal.replaceChildren(); resolve(v); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value.trim()); if (e.key === 'Escape') done(null); });
    modal.replaceChildren(h('div.dialog.small', { role: 'dialog', 'aria-modal': 'true' },
      h('h2', { style: { fontSize: '22px' } }, title), input,
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } }, h('button.btn', { on: { click: () => done(null) } }, 'Cancel'), h('button.btn.mint', { on: { click: () => done(input.value.trim()) } }, 'Save'))));
    modal.hidden = false;
    input.focus();
    input.select();
  });
}

function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    const modal = document.getElementById('modal');
    const done = (v) => { modal.hidden = true; modal.replaceChildren(); resolve(v); };
    modal.replaceChildren(h('div.dialog.small', { role: 'dialog', 'aria-modal': 'true' },
      h('h2', { style: { fontSize: '22px' } }, title), h('p', text),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } }, h('button.btn', { on: { click: () => done(false) } }, 'Cancel'), h('button.btn.mint', { on: { click: () => done(true) } }, okLabel))));
    modal.hidden = false;
  });
}

// endregion

// region Updates: a title-bar button once a new version is downloaded, and the state for Settings

App.update = { state: 'idle' };

function updateText(u) {
  u = u || App.update;
  if (!u.available) return 'Updates come to the installed app';
  if (u.enabled === false) return 'Off. Sydify won\'t look for new versions';
  if (u.state === 'checking') return 'Checking for updates…';
  if (u.state === 'downloading') return `Downloading Sydify ${u.version || ''}${u.percent ? ` · ${u.percent}%` : ''}`;
  if (u.state === 'ready') return `Sydify ${u.version} is ready. Restart to update`;
  if (u.state === 'latest') return `You have the latest version (${u.current || ''})`;
  if (u.state === 'error') return 'Couldn\'t check for updates. Sydify tries again later';
  return `Version ${u.current || ''} · checks GitHub for new versions`;
}

function renderUpdate() {
  const b = document.getElementById('update-btn');
  const u = App.update;
  const ready = u.state === 'ready';
  b.hidden = !ready;
  if (ready) {
    b.replaceChildren(icon('download'), 'Restart to update');
    b.title = `Sydify ${u.version} is ready`;
  }
  const line = document.querySelector('.update-line');
  if (line) line.textContent = updateText();
}

async function restartToUpdate() {
  const ok = await confirmBox('Restart to update?', `Sydify will close and open again on version ${App.update.version}. The music stops for a moment.`, 'Restart');
  if (ok) syd.app.installUpdate();
}

// endregion

function renderAccount() {
  const b = document.getElementById('account');
  b.replaceChildren(icon('user'));
  b.title = App.signedIn ? 'Signed in to YouTube Music' : 'Sign in (optional)';
  b.style.background = App.signedIn ? '#1E3A35' : '#1E2331';
  b.style.color = App.signedIn ? '#3DDBB4' : '#A3ABBD';
}

// region Right panel: what's playing, its lyrics, the artist and the next songs

const panel = document.getElementById('nowpanel');
let panelSong = null;

function panelVisible() {
  return App.data.settings.nowPanel !== false && !App.fullscreen && !['nowplaying', 'lyrics'].includes(App.route()?.name);
}

function renderPanel() {
  if (!panel || !pb.panelBtn) return;
  const show = panelVisible();
  panel.hidden = !show;
  pb.panelBtn.classList.toggle('on', App.data.settings.nowPanel !== false);
  pb.panelBtn.classList.toggle('dim', App.data.settings.nowPanel === false);
  pb.lyricsBtn.classList.toggle('on', App.route()?.name === 'lyrics');
  pb.lyricsBtn.classList.toggle('dim', App.route()?.name !== 'lyrics');
  if (!show) return;
  const s = Player.current();
  const key = (s?.videoId || '') + ':' + Player.pos + ':' + Player.order.length + ':' + App.isLiked(s) + ':' + Player.sourceName;
  if (key === panel.dataset.key) return;
  panel.dataset.key = key;
  if (!s) {
    panelSong = null;
    panel.replaceChildren(
      h('div.panel-head', h('b', 'Now playing'), panelClose()),
      h('div.empty', { style: { padding: '40px 10px' } }, h('b', 'Nothing playing'), 'Pick a song and it shows here, with its lyrics and what plays next.'));
    return;
  }
  const liked = App.isLiked(s);
  panelSong = s.videoId;

  const lyricsBox = h('div.panel-lyrics-lines');
  const lyricsCard = h('section.panel-card.lyrics-card', { style: { background: shade(colorFor(s.title)) } },
    h('div.panel-card-head', h('b', 'Lyrics'), h('button.linkbtn', { on: { click: () => App.go('lyrics') } }, 'Show lyrics')),
    lyricsBox);
  App.artColor(s.thumb).then((c) => { if (c && panelSong === s.videoId) lyricsCard.style.background = c; });

  const artist = (s.artists || []).find((a) => /^UC/.test(a.id || ''));
  const aboutCard = artist ? h('section.panel-card.about-card',
    h('div.about-photo', { style: { background: colorFor(artist.name) } }),
    h('div.about-body',
      h('span.muted', { style: { fontSize: '12px', fontWeight: '600' } }, 'About the artist'),
      h('b', artist.name),
      h('button.btn', { style: { alignSelf: 'flex-start' }, on: { click: () => App.go('artist', artist.id) } }, 'Go to artist'))) : null;

  const next = [];
  for (let p = Player.pos + 1; p < Player.order.length && next.length < 3; p++) next.push([p, Player.queue[Player.order[p]]]);
  const queueCard = h('section.panel-card',
    h('div.panel-card-head', h('b', 'Next in queue'), h('button.linkbtn', { on: { click: () => App.go('nowplaying') } }, 'Open queue')),
    next.length
      ? next.map(([p, t]) => h('button.qitem', { on: { click: () => Player.jump(p), contextmenu: (e) => { e.preventDefault(); songMenu(t, e); } } },
        art(t.thumb, t.title),
        h('div', { style: { minWidth: '0', display: 'flex', flexDirection: 'column', gap: '2px' } }, h('span.tt', { style: { fontSize: '13px' } }, t.title), h('span.ta', artistNames(t)))))
      : h('p.muted', { style: { margin: '4px 0 0', fontSize: '13px' } }, 'More songs like this one will be added.'));

  panel.replaceChildren(
    h('div.panel-head', h('b', Player.sourceName || 'Now playing'), panelClose()),
    h('button.panel-art', { 'aria-label': 'Open now playing', on: { click: () => App.go('nowplaying') } }, art(s.thumb, s.title)),
    h('div.panel-title',
      h('div', { style: { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '4px' } },
        h('span.panel-name', s.title),
        h('span.ta', { style: { fontSize: '14px' } }, artistLinks(s.artists, cleanSub(s.subtitle)))),
      h('button.icon-btn.sm' + (liked ? '.on' : ''), { 'aria-label': liked ? 'Remove from Liked songs' : 'Add to Liked songs', on: { click: () => App.toggleLike(s) } }, icon('heart', liked)),
      h('button.icon-btn.sm', { 'aria-label': 'More options', on: { click: (e) => songMenu(s, e) } }, icon('more'))),
    lyricsCard,
    aboutCard,
    queueCard);

  if (artist) {
    artistPhoto(artist.id).then((url) => {
      const ph = panel.querySelector('.about-photo');
      if (url && ph && panelSong === s.videoId) ph.style.backgroundImage = `url("${url.replace(/"/g, '')}")`;
    });
  }
  LyricsView.mount(lyricsBox, s, { window: 5 });
}

function panelClose() {
  return h('button.icon-btn.sm', { 'aria-label': 'Hide Now playing view', title: 'Hide', on: { click: () => App.togglePanel() } }, icon('close'));
}

// A darker version of a colour, for the lyrics card behind light text
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(v * 0.72).toString(16).padStart(2, '0');
  return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255);
}

// The line being sung, for the mini player. The main window is hidden while the mini player shows, so this goes by
// the audio's timeupdate, not by frames. Only while the mini player is open.
const miniLyric = { open: false, id: null, lines: null, idx: -2 };

function feedMiniLyric() {
  if (!miniLyric.open) return;
  const s = Player.current();
  const id = s?.videoId || null;
  if (id !== miniLyric.id) {
    // Another song: its lyrics first (the strip keeps its size until they're known, so it doesn't jump)
    miniLyric.id = id;
    miniLyric.lines = null;
    miniLyric.idx = -2;
    if (!s) return syd.player.lyric({ videoId: null, has: false, now: '', next: '' }).catch(() => {});
    Lyrics.get(s).then((l) => {
      if (miniLyric.id !== id) return;
      miniLyric.lines = l.lines || null;
      if (!l.lines) syd.player.lyric({ videoId: id, has: false, now: '', next: '' }).catch(() => {});
      else feedMiniLyric();
    });
    return;
  }
  if (!miniLyric.lines) return;
  const idx = Lyrics.indexAt(miniLyric.lines, Player.audio.currentTime);
  if (idx === miniLyric.idx) return;
  miniLyric.idx = idx;
  const now = miniLyric.lines[idx];
  const next = miniLyric.lines.slice(idx + 1).find((l) => !l.gap);
  syd.player.lyric({ videoId: id, has: true, now: !now ? '' : now.gap ? '♪' : now.text, next: next?.text || '' }).catch(() => {});
}

// endregion

// region Start

(async function start() {
  document.getElementById('nav-back').appendChild(icon('back'));
  document.getElementById('nav-fwd').appendChild(icon('fwd'));
  document.querySelector('#searchbox .sicon').appendChild(icon('search'));
  document.getElementById('win-min').appendChild(icon('min'));
  const maxBtn = document.getElementById('win-max');
  maxBtn.appendChild(icon('max'));
  document.getElementById('win-close').appendChild(icon('close'));
  document.getElementById('nav-back').addEventListener('click', () => App.back());
  document.getElementById('nav-fwd').addEventListener('click', () => App.forward());
  document.getElementById('win-min').addEventListener('click', () => syd.win.minimize());
  maxBtn.addEventListener('click', () => syd.win.maximize());
  document.getElementById('win-close').addEventListener('click', () => syd.win.close());
  document.getElementById('titlebar').addEventListener('dblclick', (e) => { if (e.target.closest('.drag, #titlebar') === e.target || e.target.classList.contains('drag')) syd.win.maximize(); });
  syd.win.onFullScreen((on) => App.setFullScreenState(on));
  syd.win.onMaximized((m) => { maxBtn.replaceChildren(icon(m ? 'restore' : 'max')); maxBtn.setAttribute('aria-label', m ? 'Restore' : 'Maximize'); });
  const menuBtn = document.getElementById('app-menu');
  menuBtn.appendChild(icon('more'));
  menuBtn.addEventListener('click', (e) => {
    const r = menuBtn.getBoundingClientRect();
    openMenu(r.left, r.bottom + 6, [
      { icon: 'settings', label: 'Settings', run: () => App.go('settings') },
      { icon: 'download', label: 'Downloads', run: () => App.go('downloads') },
      { icon: 'user', label: App.signedIn ? 'Sign out' : 'Sign in', run: () => (App.signedIn ? App.signOut() : App.askSignIn(false)) },
      '-',
      { icon: 'music', label: 'About Sydify', run: () => showAbout() },
      '-',
      { icon: 'close', label: 'Quit Sydify', run: () => syd.app.quit() }
    ]);
  });
  document.getElementById('account').addEventListener('click', () => (App.signedIn ? App.go('settings') : App.askSignIn(false)));
  renderAccount();
  document.getElementById('update-btn').addEventListener('click', restartToUpdate);
  syd.app.updateStatus().then((u) => { App.update = u; renderUpdate(); }).catch(() => {});
  syd.app.onUpdate((u) => {
    const wasReady = App.update.state === 'ready';
    App.update = { ...App.update, ...u };
    renderUpdate();
    if (u.state === 'ready' && !wasReady) toast(`Sydify ${u.version} is ready. Restart to update`);
  });

  buildPlayerBar();
  await App.refreshData();
  Player.restore(App.data.queue, App.data.settings);
  Player.on((what) => {
    feedMiniLyric();
    if (what === 'time') {
      updateTime();
    } else {
      renderPlayerBar();
      renderPanel();
    }
  });
  renderPlayerBar();

  syd.dl.onUpdate(async (u) => {
    if (u.saved.length !== App.data.downloads.length) await App.refreshData();
    App.onDownloads?.(u);
  });
  syd.dl.list().then((d) => { App.downloadDir = d.dir; }).catch(() => {});
  syd.onToast(toast);
  syd.mini.onClosed(() => { miniLyric.open = false; });
  syd.mini.onOpened(() => {
    miniLyric.open = true;
    miniLyric.id = undefined; // send this song's line again
    feedMiniLyric();
  });
  syd.yt.onAuth((a) => {
    if (a.state === 'pending') App.signinCode?.(a.url, a.code);
    else if (a.state === 'signed-in') { App.signedIn = true; renderAccount(); }
    else if (a.state === 'error') toast('Sign-in error: ' + a.message);
  });

  let started = false;
  const begin = (st) => {
    if (started) return;
    started = true;
    App.signedIn = !!st?.signedIn;
    renderAccount();
    App.go('home');
  };
  syd.yt.onReady(begin);
  // The main process may have finished connecting before this page loaded
  syd.yt.status().then((st) => { if (st && 'signedIn' in st) setTimeout(() => begin(st), 300); }).catch(() => {});
  view.replaceChildren(loading());

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest('input, textarea, select');
    if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
      e.preventDefault();
      search.focus();
      search.select();
    } else if (e.code === 'Space' && !typing && !e.target.closest('button')) {
      e.preventDefault();
      Player.toggle();
    } else if (e.altKey && e.key === 'ArrowLeft') App.back();
    else if (e.altKey && e.key === 'ArrowRight') App.forward();
    else if (e.ctrlKey && e.key === 'ArrowRight' && !typing) Player.next();
    else if (e.ctrlKey && e.key === 'ArrowLeft' && !typing) Player.prev();
    else if (e.key === 'F5') { App.cache = {}; App.reload(); }
    else if (e.key === 'F11') { e.preventDefault(); App.toggleFullScreen(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); App.toggleLyrics(); }
    else if (e.key === 'Escape' && App.fullscreen && !document.querySelector('#modal:not([hidden])')) App.toggleFullScreen();
    else if (e.key === 'Escape' && !typing && App.route()?.name === 'lyrics' && !document.querySelector('#modal:not([hidden]), #menu:not([hidden])')) App.closeLyrics();
  });
  document.addEventListener('mouseup', (e) => {
    if (e.button === 3) App.back();
    if (e.button === 4) App.forward();
  });
})();

// endregion
