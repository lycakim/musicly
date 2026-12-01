// The screens. Each returns the page's element (or a promise of it); App puts it in the main area.
'use strict';

const Views = {};

function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
}

Views.home = async () => {
  const page = h('div.page');
  const head = h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' } }, h('h1.big', greeting()));
  page.appendChild(head);
  const recent = (App.data.recent || []).slice(0, 6);
  if (recent.length) {
    page.appendChild(h('section', h('div.sec-head', h('h2.sec', 'Jump back in')), quickGrid(recent)));
  }
  const holder = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '30px' } }, loading());
  page.appendChild(holder);
  try {
    const data = App.cache.home || (App.cache.home = await syd.yt.home());
    holder.replaceChildren(...data.sections.map(shelf));
    if (!data.sections.length) holder.replaceChildren(h('div.empty', h('b', 'Nothing here yet'), 'YouTube Music sent an empty home page. Try Search.'));
  } catch (e) {
    holder.replaceChildren(errorBox(e, () => { App.cache.home = null; App.reload(); }));
  }
  return page;
};

Views.search = () => {
  const page = h('div.page');
  page.appendChild(h('h1.big', 'Search'));
  const recents = App.data.recentSearches || [];
  if (recents.length) {
    page.appendChild(h('section',
      h('div.sec-head', h('h2.sec', 'Recent searches'), h('button.linkbtn', { on: { click: async () => { await syd.store.clearSearches(); await App.refreshData(); App.reload(); } } }, 'Clear')),
      h('div.recent-searches', recents.map((q) => h('button.pill', { on: { click: () => App.search(q) } }, icon('clock'), q)))));
  }
  const played = (App.data.recent || []).slice(0, 12);
  if (played.length) {
    page.appendChild(h('section', h('div.sec-head', h('h2.sec', 'Recently played')), h('div.row', played.map(cardFor))));
  }
  const moods = ['Chill', 'Workout', 'Focus', 'Party', 'Sleep', 'Commute', 'Feel good', 'Romance', 'Pop hits', 'Hip-hop', 'R&B', 'Rock classics', 'Dance', 'Indie', 'OPM', 'K-pop', 'Acoustic', 'Jazz'];
  page.appendChild(h('section',
    h('div.sec-head', h('h2.sec', 'Moods and genres')),
    h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '14px' } },
      moods.map((m) => h('button', {
        style: { height: '96px', border: '0', borderRadius: '14px', background: colorFor(m + 'x'), color: '#F2F4F8', textAlign: 'left', padding: '16px', position: 'relative', overflow: 'hidden', fontFamily: 'var(--head)', fontSize: '19px', fontWeight: '700' },
        on: { click: () => App.search(m + ' playlist') }
      }, m, h('span', { style: { position: 'absolute', right: '-18px', bottom: '-22px', width: '84px', height: '84px', borderRadius: '18px', transform: 'rotate(22deg)', background: 'rgba(61,219,180,0.28)' } }))))));
  return page;
};

Views.results = async (q) => {
  const page = h('div.page');
  const tabsBox = h('div.pills', { role: 'tablist' });
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '30px' } }, loading());
  page.append(tabsBox, body);
  let data;
  try {
    data = await syd.yt.search(q);
  } catch (e) {
    body.replaceChildren(errorBox(e, () => App.reload()));
    return page;
  }
  App.refreshData();
  const tabs = [['all', 'All'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists']];
  let tab = App.state.tab || 'all';
  const render = () => {
    tabsBox.replaceChildren(...tabs.map(([k, label]) => h('button.pill' + (tab === k ? '.on' : ''), { role: 'tab', 'aria-selected': tab === k ? 'true' : 'false', on: { click: () => { tab = k; App.state.tab = k; render(); } } }, label)));
    const parts = [];
    if (tab === 'all') {
      if (data.top || data.songs.length) {
        const top = data.top;
        parts.push(h('div.top-row',
          top && h('section', { style: { flex: '1 1 340px', display: 'flex', flexDirection: 'column', gap: '12px' } },
            h('h2.sec', 'Top result'),
            h('button.top-card' + (top.round ? '.round' : ''), { on: { click: () => (top.kind === 'song' ? Player.playRadio(top) : App.open(top)) } },
              art(top.thumb, top.title, null, top.round ? 'user' : 'music'),
              h('span.t', top.title),
              h('span', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('span.tag', top.kind[0].toUpperCase() + top.kind.slice(1)),
                h('span.muted', { style: { fontSize: '13px' } }, cleanSub(top.subtitle))),
              top.kind !== 'artist' && h('span.play', { role: 'img', 'aria-label': 'Play' }, playIcon()))),
          data.songs.length && h('section.top-songs', h('h2.sec', { style: { marginBottom: '12px' } }, 'Songs'), trackTable(data.songs.slice(0, 5), { compact: true }))));
      }
      if (data.albums.length) parts.push(shelfOf('Albums and singles', data.albums, 'albums'));
      if (data.artists.length) parts.push(shelfOf('Artists', data.artists, 'artists'));
      if (data.playlists.length) parts.push(shelfOf('Playlists', data.playlists, 'playlists'));
    } else if (tab === 'songs') {
      parts.push(trackTable(data.songs));
    } else {
      parts.push(h('div.grid', data[tab].map(cardFor)));
    }
    if (!parts.length) parts.push(h('div.empty', h('b', 'No results'), `Nothing found for "${q}".`));
    body.replaceChildren(...parts);
  };
  const shelfOf = (title, list, key) => h('section',
    h('div.sec-head', h('h2.sec', title), list.length > 6 && h('button.linkbtn', { on: { click: () => { tab = key; App.state.tab = key; render(); } } }, 'Show all')),
    h('div.row', list.map(cardFor)));
  render();
  return page;
};

function pageTitle(el) {
  return el?.closest?.('.page')?.querySelector('h1')?.textContent || '';
}

// The big play button shows Pause while this page's list is the one playing, and then pauses or resumes it
function heroActions(list, extra, key) {
  const btn = h('button.play-big', {
    on: {
      click: () => {
        if (!list.length) return;
        if (key && Player.source === key && Player.current()) Player.toggle();
        else Player.playList(list, 0, key, pageTitle(btn));
      }
    }
  });
  const update = () => {
    const on = !!key && Player.source === key && Player.playing;
    btn.replaceChildren(on ? pauseIcon() : playIcon());
    btn.setAttribute('aria-label', on ? 'Pause' : 'Play');
    btn.title = on ? 'Pause' : 'Play';
  };
  update();
  const off = Player.on((what) => {
    if (!btn.isConnected) return off();
    if (what !== 'time') update();
  });
  return h('div.actions',
    btn,
    h('button.icon-btn', { 'aria-label': 'Shuffle', title: 'Shuffle', on: { click: () => { if (!list.length) return; Player.setShuffle(true); Player.playList(list, Math.floor(Math.random() * list.length), key, pageTitle(btn)); } } }, icon('shuffle')),
    extra);
}

function downloadAllBtn(list) {
  const all = list.length && list.every((s) => App.isDownloaded(s));
  return h('button.icon-btn' + (all ? '.on' : ''), {
    'aria-label': all ? 'Downloaded' : 'Download all',
    title: all ? 'Downloaded' : 'Download all',
    on: { click: () => { if (all) return; list.forEach((s) => App.download(s, true)); toast(`Downloading ${list.length} songs`); } }
  }, icon('download'));
}

// The big banner on list pages. With a wide photo (a mix's artist) it fills the banner behind a huge title; otherwise
// the cover sits on the left and a blurred copy of it colours the banner
function banner({ kind, title, desc, sub, artEl, image, photo, color }) {
  const bg = h('div.bg' + (photo ? '' : '.blur'));
  const setBg = (url) => { bg.style.backgroundImage = url ? `url("${String(url).replace(/"/g, '')}")` : 'none'; };
  setBg(photo || image);
  const head = h('header.banner' + (photo ? '.wide' : ''), { style: { background: color || '#1A2033' } },
    bg,
    photo ? null : artEl,
    h('div.info',
      h('span.kind', kind),
      h('h1' + (title.length > 22 ? '.long' : ''), title),
      desc && h('span.desc', desc),
      sub && h('span.sub', sub)));
  head.setPhoto = (url) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!head.isConnected && !document.body.contains(head)) return;
      bg.style.opacity = '0';
      setTimeout(() => {
        bg.classList.remove('blur');
        head.classList.add('wide');
        artEl?.remove();
        setBg(url);
        bg.style.opacity = '1';
      }, 200);
    };
    img.src = url;
  };
  return head;
}

function widePhoto(thumb) {
  return thumb ? thumb.replace(/=w\d+-h\d+[^/]*$/, '=w1440-h600-p-l90-rj') : '';
}

async function artistPhoto(artistId) {
  if (!artistId) return '';
  const key = 'artistPhoto:' + artistId;
  if (App.cache[key] !== undefined) return App.cache[key];
  try {
    const a = await syd.yt.artist(artistId);
    App.cache[key] = widePhoto(a.thumb);
  } catch {
    App.cache[key] = '';
  }
  return App.cache[key];
}

function madeFor(text) {
  return [h('span.badge', icon('music')), text];
}

Views.album = async (id) => {
  const a = await syd.yt.album(id);
  const page = h('div.page.flush');
  page.appendChild(banner({
    kind: (a.subtitle.split(' • ')[0]) || 'Album',
    title: a.title,
    sub: [artistLinks(a.artists), ' • ', a.subtitle.split(' • ').slice(1).join(' • ')],
    artEl: art(a.thumb, a.title),
    image: a.thumb,
    color: colorFor(a.title)
  }));
  page.appendChild(heroActions(a.tracks, [downloadAllBtn(a.tracks)], 'album:' + id));
  page.appendChild(h('div', { style: { padding: '0 28px' } }, trackTable(a.tracks, { album: false, noArt: true, source: 'album:' + id })));
  if (a.sections?.length) page.appendChild(h('div.inner', { style: { marginTop: '36px' } }, a.sections.map(shelf)));
  return page;
};

Views.artist = async (id) => {
  const a = await syd.yt.artist(id);
  if (!a.title && !a.sections.length) return h('div.empty', h('b', 'Artist not found'), 'YouTube Music has no page for this artist.');
  const page = h('div.page.flush');
  const hero = h('header.artist-hero', a.thumb && h('img.bg', { src: a.thumb.replace(/=w\d+-h\d+[^/]*$/, '=w1440-h600-p-l90-rj'), alt: '', referrerpolicy: 'no-referrer' }),
    h('h1', a.title), a.subtitle && h('span.sub', a.subtitle));
  page.appendChild(hero);
  const topSongs = (a.sections.find((s) => s.items.every((x) => x.kind === 'song') && s.layout === 'list') || {}).items || [];
  page.appendChild(heroActions(topSongs, [
    h('button.btn', { on: { click: () => topSongs[0] && Player.playRadio(topSongs[0]) } }, icon('radio'), 'Radio')
  ], 'artist:' + id));
  page.appendChild(h('div.inner', a.sections.map(shelf), a.description && h('section', h('h2.sec', { style: { marginBottom: '10px' } }, 'About'), h('p.muted', { style: { maxWidth: '760px', lineHeight: '1.6', margin: '0' } }, a.description))));
  return page;
};

Views.playlist = async (id) => {
  const p = await syd.yt.playlist(id);
  const page = h('div.page.flush');
  page.appendChild(banner({
    kind: 'Playlist',
    title: p.title,
    desc: p.description,
    sub: p.subtitle.replace(/^Playlist • /, ''),
    artEl: art(p.thumb, p.title),
    image: p.thumb,
    color: colorFor(p.title)
  }));
  page.appendChild(heroActions(p.tracks, [downloadAllBtn(p.tracks)], 'playlist:' + id));
  page.appendChild(h('div', { style: { padding: '0 28px' } }, p.tracks.length ? trackTable(p.tracks, { source: 'playlist:' + id }) : h('div.empty', 'This playlist is empty.')));
  return page;
};

Views.mix = async (id) => {
  const seed = App.mixSeeds?.[id] || (App.data.recent || []).find((s) => s.videoId === id) || { videoId: id, title: '' };
  let tracks = App.cache['mix:' + id];
  if (!tracks) {
    tracks = await syd.yt.upNext(id);
    if (seed.title && tracks[0]?.videoId !== id) tracks = [{ ...seed, videoId: id }, ...tracks.filter((t) => t.videoId !== id)];
    // A mix is numbered 1, 2, 3…, not by each song's place on its album
    tracks = tracks.map((t) => ({ ...t, index: '' }));
    App.cache['mix:' + id] = tracks;
  }
  const first = tracks[0] || seed;
  const name = `${seed.title || first.title} mix`;
  const people = [];
  for (const t of tracks) for (const a of t.artists || []) if (a.name && !people.includes(a.name)) people.push(a.name);
  const total = tracks.reduce((n, t) => n + (t.seconds || 0), 0);
  const length = total >= 3600 ? `${Math.floor(total / 3600)} hr ${Math.round((total % 3600) / 60)} min` : `${Math.round(total / 60)} min`;
  const thumbs = [...new Set(tracks.map((t) => t.thumb).filter(Boolean))].slice(0, 4);
  const cover = thumbs.length >= 4
    ? h('div.art', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr' } }, thumbs.map((t) => h('img', { src: t, alt: '', referrerpolicy: 'no-referrer', style: { width: '100%', height: '100%', objectFit: 'cover' } })))
    : art(seed.thumb || first.thumb, name);
  const page = h('div.page.flush');
  const head = banner({
    kind: 'Mix',
    title: name,
    desc: people.length ? `${people.slice(0, 3).join(', ')}${people.length > 3 ? ' and more' : ''}` : '',
    sub: madeFor(`Based on ${seed.title || first.title} • ${songs(tracks.length)}${total ? ', ' + length : ''}`),
    artEl: cover,
    image: seed.thumb || first.thumb,
    color: colorFor(name)
  });
  page.appendChild(head);
  // Like a daily mix: the main artist's photo across the whole banner, once it has loaded
  const mainArtist = [...(seed.artists || []), ...(first.artists || [])].find((a) => /^UC/.test(a.id || ''));
  if (mainArtist) artistPhoto(mainArtist.id).then((url) => { if (url) head.setPhoto(url); });
  page.appendChild(heroActions(tracks, [
    downloadAllBtn(tracks),
    h('button.btn', { on: { click: () => App.saveAsPlaylist(name, tracks) } }, icon('plus'), 'Save as playlist')
  ], 'mix:' + id));
  page.appendChild(h('div', { style: { padding: '0 28px' } }, tracks.length ? trackTable(tracks, { source: 'mix:' + id }) : h('div.empty', 'YouTube Music sent no songs for this mix.')));
  return page;
};

Views.liked = () => {
  const list = App.data.liked || [];
  const page = h('div.page.flush');
  page.appendChild(banner({
    kind: 'Playlist',
    title: 'Liked songs',
    sub: madeFor(`${songs(list.length)} · saved on this PC`),
    artEl: h('div.art', { style: { background: '#3DDBB4', color: '#04221B', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, (() => { const i = icon('heart', true); i.style.width = '88px'; i.style.height = '88px'; return i; })()),
    color: '#1D4A40'
  }));
  page.appendChild(heroActions(list, [downloadAllBtn(list)], 'liked'));
  page.appendChild(h('div', { style: { padding: '0 28px' } }, list.length ? trackTable(list, { liked: true, source: 'liked' }) : h('div.empty', h('b', 'Songs you like will show here'), 'Tap the heart on any song.')));
  return page;
};

Views.local = (id) => {
  const p = App.data.playlists.find((x) => x.id === id);
  if (!p) return h('div.empty', h('b', 'Playlist not found'));
  const page = h('div.page.flush');
  const thumbs = p.tracks.slice(0, 4).map((t) => t.thumb);
  const cover = thumbs.length >= 4
    ? h('div.art', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr' } }, thumbs.map((t) => h('img', { src: t, alt: '', referrerpolicy: 'no-referrer', style: { width: '100%', height: '100%', objectFit: 'cover' } })))
    : art(thumbs[0], p.name);
  page.appendChild(banner({
    kind: 'Playlist · on this PC',
    title: p.name,
    sub: songs(p.tracks.length),
    artEl: cover,
    image: thumbs[0],
    color: colorFor(p.name)
  }));
  page.appendChild(heroActions(p.tracks, [
    downloadAllBtn(p.tracks),
    h('button.icon-btn', { 'aria-label': 'Rename', title: 'Rename', on: { click: () => App.renamePlaylist(p) } }, icon('edit')),
    h('button.icon-btn', { 'aria-label': 'Delete playlist', title: 'Delete playlist', on: { click: () => App.deletePlaylist(p) } }, icon('trash'))
  ], 'local:' + p.id));
  page.appendChild(h('div', { style: { padding: '0 28px' } }, p.tracks.length ? trackTable(p.tracks, { localPlaylist: p.id, source: 'local:' + p.id }) : h('div.empty', h('b', 'Nothing here yet'), 'Right-click any song and choose "Add to playlist".')));
  return page;
};

Views.library = async () => {
  const page = h('div.page');
  page.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px' } }, h('h1.big', 'Your library'), h('span', { style: { flex: '1' } }), h('button.btn', { on: { click: () => App.newPlaylist() } }, icon('plus'), 'New playlist')));
  const cards = [
    { kind: 'liked', title: 'Liked songs', subtitle: `Playlist · ${songs((App.data.liked || []).length)}`, liked: true },
    ...App.data.playlists.map((p) => ({ kind: 'local', id: p.id, title: p.name, subtitle: `Playlist · ${songs(p.tracks.length)}`, thumb: p.tracks[0]?.thumb }))
  ];
  page.appendChild(h('section', h('div.sec-head', h('h2.sec', 'Playlists on this PC')), h('div.grid', cards.map((c) => {
    const b = h('button.card', { on: { click: () => App.go(c.kind, c.id) } },
      c.liked ? h('div.art', { style: { background: '#3DDBB4', color: '#04221B', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, (() => { const i = icon('heart', true); i.style.width = '56px'; i.style.height = '56px'; return i; })()) : art(c.thumb, c.title),
      h('span.t', c.title), h('span.s', c.subtitle));
    return b;
  }))));
  const played = (App.data.recent || []).slice(0, 12);
  if (played.length) page.appendChild(h('section', h('div.sec-head', h('h2.sec', 'Recently played')), h('div.row', played.map(cardFor))));
  const ytBox = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '30px' } });
  page.appendChild(ytBox);
  if (App.signedIn) {
    ytBox.appendChild(loading());
    try {
      const lib = await syd.yt.library();
      ytBox.replaceChildren(...(lib?.sections || []).map((s) => shelf({ ...s, title: s.title || 'From YouTube Music' })));
    } catch (e) {
      ytBox.replaceChildren(h('p.muted', 'Could not load your YouTube Music library: ' + e.message));
    }
  } else {
    ytBox.appendChild(h('div.panel', { style: { display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
      h('div', { style: { flex: '1 1 300px' } }, h('b', 'Your YouTube Music library'), h('div.muted', { style: { fontSize: '13px', marginTop: '4px' } }, 'Sign in to see the playlists, albums and artists you saved in YouTube Music. You can use Sydify without signing in.')),
      h('button.btn.mint', { on: { click: () => App.askSignIn(false) } }, 'Sign in')));
  }
  return page;
};

Views.downloads = async () => {
  const page = h('div.page');
  const info = await syd.dl.list();
  const total = info.saved.reduce((n, d) => n + (d.size || 0), 0);
  const mb = (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(0.1, b / 1e6).toFixed(1) + ' MB');
  page.appendChild(h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px' } },
    h('div', h('h1.big', 'Downloads'), h('div.muted', { style: { fontSize: '13px', marginTop: '4px' } }, 'Songs saved on this PC play with no internet.')),
    h('span', { style: { flex: '1' } }),
    info.saved.length && h('button.btn.mint', { on: { click: () => { Player.setShuffle(true); Player.playList(info.saved, Math.floor(Math.random() * info.saved.length)); } } }, playIcon(), 'Shuffle downloads')));
  page.appendChild(h('div.panel', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '16px' } },
    h('div', { style: { flex: '1 1 260px' } }, h('b', `${mb(total)} in ${info.saved.length} song${info.saved.length === 1 ? '' : 's'}`), h('div.muted', { style: { fontSize: '12px', marginTop: '3px' } }, info.dir)),
    h('button.btn', { on: { click: () => syd.dl.openFolder() } }, icon('folder'), 'Open folder'),
    h('button.btn', { on: { click: async () => { await syd.dl.chooseFolder(); App.reload(); } } }, 'Change folder')));
  const activeBox = h('section');
  const renderActive = (active) => {
    if (!active.length) return activeBox.replaceChildren();
    activeBox.replaceChildren(h('h2.sec', { style: { fontSize: '17px', marginBottom: '8px' } }, `Downloading · ${active.length}`),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, active.map((d) => h('div.dlrow',
        art(d.song.thumb, d.song.title),
        h('div', { style: { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '6px' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } }, h('span.tt', d.song.title), h('span.muted', { style: { fontSize: '12px' } }, d.total ? `${mb(d.received)} of ${mb(d.total)}` : 'Starting…')),
          h('div.bar', h('i', { style: { width: (d.total ? (100 * d.received) / d.total : 0) + '%' } }))),
        h('button.icon-btn.sm', { 'aria-label': 'Cancel download', on: { click: () => syd.dl.cancel(d.song.videoId) } }, icon('close'))))));
  };
  renderActive(info.active);
  page.appendChild(activeBox);
  App.onDownloads = (u) => {
    renderActive(u.active);
    if (u.saved.length !== info.saved.length) App.reload();
  };
  page.appendChild(h('section', h('h2.sec', { style: { fontSize: '17px', marginBottom: '8px' } }, 'On this PC'),
    info.saved.length ? trackTable(info.saved, { source: 'downloads' }) : h('div.empty', h('b', 'No downloads yet'), 'Right-click a song and choose Download, or use the download button on an album or playlist.')));
  return page;
};

Views.settings = () => {
  const s = App.data.settings;
  const set = (k) => (v) => { syd.store.setSetting(k, v).then((st) => { App.data.settings = st; }); };
  const select = (k, options) => {
    const el = h('select.sel', { 'aria-label': k, on: { change: (e) => set(k)(e.target.value) } }, options.map(([v, label]) => h('option', { value: v, selected: s[k] === v }, label)));
    return el;
  };
  const row = (title, hint, control) => h('div.setrow', h('div.lab', h('b', title), h('span', hint)), control);
  const page = h('div.page');
  page.appendChild(h('h1.big', 'Settings'));
  const account = App.signedIn
    ? h('div.panel', { style: { display: 'flex', alignItems: 'center', gap: '14px' } },
      h('span.avatar', { style: { width: '48px', height: '48px', borderRadius: '24px' } }, icon('user')),
      h('div', { style: { flex: '1' } }, h('b', 'Signed in to YouTube Music'), h('div.muted', { style: { fontSize: '12px' } }, 'Your YouTube Music library shows in Your library.')),
      h('button.btn', { on: { click: () => App.signOut() } }, 'Sign out'))
    : h('div.panel', { style: { display: 'flex', alignItems: 'center', gap: '14px' } },
      h('span.avatar', { style: { width: '48px', height: '48px', borderRadius: '24px' } }, icon('user')),
      h('div', { style: { flex: '1' } }, h('b', 'Not signed in'), h('div.muted', { style: { fontSize: '12px' } }, 'Optional. Sign in for your YouTube Music library, or when YouTube asks to confirm you are not a bot.')),
      h('button.btn.mint', { on: { click: () => App.askSignIn(false) } }, 'Sign in'));
  page.appendChild(h('div.cols',
    h('div',
      account,
      h('div.panel',
        h('h3', 'PLAYBACK'),
        row('Streaming quality', 'High uses about 120 MB an hour', select('streamQuality', [['high', 'High'], ['normal', 'Normal']])),
        row('Download quality', 'High saves AAC at up to 256 kbps when YouTube has it', select('downloadQuality', [['high', 'High'], ['normal', 'Normal']])),
        row('Even out volume', 'Plays loud songs quieter, using YouTube\'s loudness number', switchEl(s.normalize, 'Even out volume', set('normalize'))))),
    h('div',
      h('div.panel',
        h('h3', 'WINDOWS'),
        row('Start with Windows', 'Opens in the system tray when you sign in to Windows', switchEl(s.startWithWindows, 'Start with Windows', set('startWithWindows'))),
        row('Keep playing when closed', 'The close button hides Sydify in the tray', switchEl(s.closeToTray, 'Keep playing when closed', set('closeToTray'))),
        row('Song change pop-up', 'A Windows notification for each new song while the window is in the background', switchEl(s.songPopup, 'Song change pop-up', set('songPopup'))),
        h('div.setrow',
          h('div.lab', h('b', 'Automatic updates'), h('span.update-line', updateText())),
          App.update.state === 'ready'
            ? h('button.btn.mint', { on: { click: () => restartToUpdate() } }, 'Restart')
            : h('button.btn', { disabled: !App.update.available || s.autoUpdate === false, on: { click: async () => {
              App.update = { ...App.update, state: 'checking' };
              renderUpdate();
              try { App.update = { ...App.update, ...(await syd.app.checkForUpdate()) }; } catch (e) { App.update = { ...App.update, state: 'error' }; }
              renderUpdate();
            } } }, 'Check now'),
          switchEl(s.autoUpdate !== false, 'Automatic updates', (v) => { set('autoUpdate')(v); App.update = { ...App.update, enabled: v }; renderUpdate(); })),
        row('Downloads folder', App.downloadDir || 'Music\\Sydify', h('button.btn', { on: { click: async () => { App.downloadDir = await syd.dl.chooseFolder(); App.reload(); } } }, 'Change'))))));
  return page;
};

Views.nowplaying = () => {
  const root = h('div.np');
  const render = () => {
    const s = Player.current();
    if (!s) {
      root.replaceChildren(h('div.empty', { style: { width: '100%' } }, h('b', 'Nothing playing'), 'Pick a song to start.'));
      return;
    }
    const bg = h('div.bgart', { style: { backgroundImage: s.thumb ? `url("${s.thumb.replace(/"/g, '')}")` : 'none' } });
    const liked = App.isLiked(s);
    const left = h('section.np-song',
      h('div', { style: { display: 'flex', gap: '8px' } }, h('button.btn', { on: { click: () => App.closeNowPlaying() } }, icon('down'), 'Close')),
      art(s.thumb, s.title),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
        h('div', { style: { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('span.t', s.title),
          h('span.ta', { style: { fontSize: '14px' } }, artistLinks(s.artists, cleanSub(s.subtitle)), s.album?.name ? [' · ', s.album.id ? h('a', { text: s.album.name, on: { click: () => App.go('album', s.album.id) } }) : s.album.name] : null)),
        h('button.icon-btn' + (liked ? '.on' : ''), { 'aria-label': liked ? 'Liked' : 'Like', on: { click: () => App.toggleLike(s) } }, icon('heart', liked)),
        h('button.icon-btn', { 'aria-label': 'More options', on: { click: (e) => songMenu(s, e) } }, icon('more'))));
    const lyrBox = h('div.lyr');
    const src = h('span.muted.lyr-src', { style: { fontSize: '12px' } }, '');
    const lyrics = h('section.np-lyrics',
      h('div.pills', h('button.pill.on', { type: 'button', title: 'Lyrics view (Ctrl+L)', on: { click: () => App.go('lyrics') } }, 'Lyrics', icon('expand'))),
      lyrBox, src);
    const queue = buildQueue();
    root.replaceChildren(bg, left, lyrics, queue);
    LyricsView.mount(lyrBox, s, { onLoad: (l) => { src.textContent = Lyrics.sourceText(l); } });
  };
  const renderQueueOnly = () => {
    const old = root.querySelector('.np-queue');
    if (old) old.replaceWith(buildQueue());
  };
  const buildQueue = () => {
    const queue = h('aside.np-queue', h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' } }, h('h2.sec', { style: { fontSize: '18px' } }, 'Up next'), h('span.muted', { style: { fontSize: '12px' } }, songs(Math.max(0, Player.order.length - Player.pos - 1)))));
    Player.order.forEach((qi, p) => {
      if (p < Player.pos - 1 || p > Player.pos + 40) return;
      const t = Player.queue[qi];
      queue.appendChild(h('div.qitem' + (p === Player.pos ? '.now' : ''), { role: 'button', tabindex: '0', on: { click: () => Player.jump(p), keydown: (e) => { if (e.key === 'Enter') Player.jump(p); }, contextmenu: (e) => { e.preventDefault(); songMenu(t, e); } } },
        art(t.thumb, t.title),
        h('div', { style: { minWidth: '0', display: 'flex', flexDirection: 'column', gap: '2px' } }, h('span.tt', { style: { fontSize: '13px' } }, t.title), h('span.ta', p === Player.pos ? 'Now playing' : artistNames(t))),
        p !== Player.pos && h('button.icon-btn.sm.x', { 'aria-label': 'Remove from queue', on: { click: (e) => { e.stopPropagation(); Player.removeAt(p); } } }, icon('close'))));
    });
    return queue;
  };
  let lastId = null;
  const off = Player.on((what) => {
    if (!root.isConnected) return off();
    if (what === 'time') return;
    const key = Player.current()?.videoId + ':' + Player.pos + ':' + Player.order.length;
    if (key !== lastId) {
      const songChanged = String(lastId).split(':')[0] !== String(Player.current()?.videoId);
      lastId = key;
      if (songChanged) render();
      else renderQueueOnly();
    }
  });
  lastId = Player.current()?.videoId + ':' + Player.pos + ':' + Player.order.length;
  render();
  return root;
};

// The lyrics view (the player bar's lyrics button, Ctrl+L): only the words, large, on the colour of the song's artwork
Views.lyrics = () => {
  const root = h('div.lyv');
  let shownId;
  const render = () => {
    const s = Player.current();
    shownId = s?.videoId || null;
    if (!s) {
      root.style.removeProperty('--art');
      root.replaceChildren(h('div.empty', { style: { width: '100%' } }, h('b', 'Nothing playing'), 'Pick a song and its lyrics show here.'),
        h('button.btn.lyv-close', { type: 'button', on: { click: () => App.closeLyrics() } }, icon('down'), 'Close'));
      return;
    }
    root.style.setProperty('--art', shade(colorFor(s.title))); // until the artwork's own colour is known
    App.artColor(s.thumb).then((c) => { if (c && shownId === s.videoId) root.style.setProperty('--art', c); });
    const box = h('div.lyr.lyr-big');
    const src = h('span.lyv-src');
    root.replaceChildren(
      h('header.lyv-head',
        art(s.thumb, s.title),
        h('div.lyv-meta', h('b', s.title), h('span', artistNames(s))),
        h('button.btn', { type: 'button', title: 'Close (Esc)', on: { click: () => App.closeLyrics() } }, icon('down'), 'Close')),
      h('div.lyv-body', box),
      src);
    LyricsView.mount(box, s, { anchor: 0.3, onLoad: (l) => { src.textContent = Lyrics.sourceText(l); } });
  };
  let seen = false;
  const off = Player.on((what) => {
    if (!root.isConnected) {
      if (seen) off();
      return;
    }
    seen = true;
    if (what !== 'time' && (Player.current()?.videoId || null) !== shownId) render();
  });
  render();
  return root;
};
