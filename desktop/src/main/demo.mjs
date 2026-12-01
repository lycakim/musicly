// Demo mode (SYD_DEMO=1): made-up artists, songs, cover art and lyrics, with silent audio, for screenshots and trying
// the interface without touching YouTube. Nothing here is real music.

const PALETTE = [['#2F4268', '#3DDBB4'], ['#6B3A5A', '#FFB547'], ['#3A5F4F', '#E8D9A8'], ['#7A4E2D', '#F2C38B'], ['#34406B', '#9FB4FF'], ['#5A2E3E', '#FF8A7A'], ['#2D5966', '#BDEFE2'], ['#5C5A2A', '#F2F4F8']];

function hash(s) {
  let n = 0;
  for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

// A simple square cover: a coloured ground, a big circle and a ring, placed by the title
export function cover(seed) {
  const n = hash(seed);
  const [bg, fg] = PALETTE[n % PALETTE.length];
  const cx = 55 + (n % 30);
  const cy = 55 + ((n >> 5) % 30);
  const rx = 22 + ((n >> 9) % 18);
  const ry = 22 + ((n >> 13) % 18);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${26 + (n % 10)}" fill="${fg}" opacity="0.85"/>` +
    `<circle cx="${100 - rx}" cy="${100 - ry}" r="9" fill="none" stroke="#F2F4F8" stroke-width="3" opacity="0.8"/>` +
    `<rect x="12" y="78" width="${20 + (n % 30)}" height="4" rx="2" fill="#F2F4F8" opacity="0.6"/></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// A wide artist "photo": overlapping shapes in the artist's colours
export function photo(seed) {
  const n = hash(seed);
  const [bg, fg] = PALETTE[n % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 100" preserveAspectRatio="xMidYMid slice"><rect width="240" height="100" fill="${bg}"/>` +
    `<circle cx="${150 + (n % 40)}" cy="38" r="54" fill="${fg}" opacity="0.55"/>` +
    `<circle cx="${60 + (n % 30)}" cy="70" r="40" fill="#0B0D14" opacity="0.25"/>` +
    `<circle cx="200" cy="80" r="16" fill="none" stroke="#F2F4F8" stroke-width="3" opacity="0.6"/></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

const ARTISTS = ['The Quiet Arcs', 'Lumen Vale', 'Northbound', 'Kai Merrow', 'Velvet Lines', 'Orchid Bay', 'Mira Solenne', 'Juno Park', 'Harbor Lights', 'Static Bloom Club'];
const artistId = (name) => 'UCdemo' + hash(name).toString(36);
const artistRef = (name) => ({ name, id: artistId(name) });

const ALBUMS = [
  ['Paper Satellites', 'The Quiet Arcs', 2026, ['First Orbit', 'Paper Satellites', 'Hollow Moonlight', 'Quiet Arcade', 'Small Hours', 'Ferris Light', 'Long Exposure', 'Signal Fires', 'Afterglow Radio', 'Landing']],
  ['Harbor Lights', 'Lumen Vale', 2025, ['Neon Harbor', 'Lighthouse Code', 'Salt and Static', 'Blue Hour Ferry', 'Pier 9', 'Undertow', 'Tide Tables', 'Night Swim']],
  ['Glass Rivers', 'Northbound', 2026, ['Glass Rivers', 'North Wind Choir', 'Cold Open', 'Driftwood', 'Snowline', 'Paper Maps']],
  ['Slow Orbit', 'Kai Merrow', 2024, ['Slow Orbit', 'Weightless', 'Moonwalk Club', 'Low Earth', 'Re-entry']],
  ['Midnight Transit', 'Velvet Lines', 2025, ['Midnight Transit', 'Last Train Home', 'Platform 4', 'City at 3AM', 'Taillights', 'Overpass']],
  ['Lanterns', 'Orchid Bay', 2026, ['Lanterns', 'Paper Boats', 'Firefly Season', 'Riverlight', 'Monsoon Letters']],
  ['Golden Hour Static', 'Mira Solenne', 2025, ['Golden Hour Static', 'Sunroom', 'Polaroid Summer', 'Warm Tape', 'Late Bloom', 'Honey Light']],
  ['Runaway Signals', 'Juno Park', 2026, ['Runaway Signals', 'Static Hearts', 'Radio Tower', 'Frequency', 'Out of Range']]
];

function dur(title) {
  const s = 170 + (hash(title) % 110);
  return { seconds: s, duration: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
}

const SONGS = [];
const ALBUM_ITEMS = [];
for (const [album, artist, year, titles] of ALBUMS) {
  const id = 'MPREdemo' + hash(album).toString(36);
  ALBUM_ITEMS.push({ kind: 'album', id, title: album, subtitle: `Album • ${artist} • ${year}`, artists: [artistRef(artist)], thumb: cover(album), year, titles });
  titles.forEach((t, i) => SONGS.push({
    kind: 'song', id: 'demo' + hash(t + artist).toString(36).padStart(7, '0').slice(0, 11), videoId: 'demo' + hash(t + artist).toString(36).padStart(7, '0').slice(0, 11),
    title: t, artists: [artistRef(artist)], album: { name: album, id }, thumb: cover(album), subtitle: `${artist} • ${album}`, index: String(i + 1), ...dur(t)
  }));
}
const song = (title) => SONGS.find((s) => s.title === title);

const PLAYLISTS = [
  ['Late night drive', 'Slow synths and city lights, for the long way home.', ['Midnight Transit', 'Neon Harbor', 'Glass Rivers', 'Slow Orbit', 'Hollow Moonlight', 'Lanterns', 'Golden Hour Static', 'Runaway Signals', 'Taillights', 'Night Swim', 'City at 3AM', 'Afterglow Radio']],
  ['Focus flow', 'Calm, steady music to work to.', ['Weightless', 'Low Earth', 'Snowline', 'Driftwood', 'Riverlight', 'Sunroom', 'Small Hours', 'Tide Tables']],
  ['Sunday coffee', 'Warm and easy.', ['Warm Tape', 'Polaroid Summer', 'Paper Boats', 'Honey Light', 'Blue Hour Ferry', 'Ferris Light']],
  ['Indie rising', 'New indie from the bands everyone will know next year.', ['Paper Satellites', 'Static Hearts', 'Lighthouse Code', 'Firefly Season', 'North Wind Choir', 'Moonwalk Club']]
];
const PLAYLIST_ITEMS = PLAYLISTS.map(([name, desc, titles]) => ({
  kind: 'playlist', id: 'VLdemo' + hash(name).toString(36), title: name, subtitle: `Playlist • Sydify demo • ${titles.length} songs`, description: desc,
  thumb: cover(name + ' list'), titles
}));

const ARTIST_ITEMS = ARTISTS.map((name) => ({ kind: 'artist', id: artistId(name), title: name, subtitle: `Artist • ${(1 + (hash(name) % 40) / 10).toFixed(1)}M monthly audience`, thumb: photo(name), round: true }));

function mixFor(s) {
  const others = SONGS.filter((x) => x.videoId !== s.videoId);
  const start = hash(s.title) % others.length;
  return [s, ...others.slice(start), ...others.slice(0, start)].slice(0, 30);
}

export function home() {
  const quick = ['Paper Satellites', 'Neon Harbor', 'Glass Rivers', 'Slow Orbit', 'Midnight Transit', 'Lanterns', 'Golden Hour Static', 'Runaway Signals', 'Hollow Moonlight', 'Weightless', 'Sunroom', 'Static Hearts'].map(song);
  const mixes = ['Hollow Moonlight', 'Lighthouse Code', 'North Wind Choir', 'Moonwalk Club', 'Last Train Home', 'Firefly Season'].map(song);
  return {
    sections: [
      { title: 'Quick picks', layout: 'cards', items: quick },
      { title: 'Song mixes', layout: 'cards', items: mixes },
      { title: 'New releases', layout: 'cards', items: ALBUM_ITEMS.slice(0, 6) },
      { title: 'Playlists for you', layout: 'cards', items: PLAYLIST_ITEMS },
      { title: 'Artists you might like', layout: 'cards', items: ARTIST_ITEMS.slice(0, 6) }
    ]
  };
}

export function search(q) {
  const ql = String(q || '').toLowerCase();
  const match = (t) => t.toLowerCase().includes(ql) || ql.split(/\s+/).some((w) => w.length > 2 && t.toLowerCase().includes(w));
  const songs = SONGS.filter((s) => match(s.title) || match(artistsOf(s))).slice(0, 20);
  const albums = ALBUM_ITEMS.filter((a) => match(a.title) || match(a.subtitle));
  const artists = ARTIST_ITEMS.filter((a) => match(a.title));
  const playlists = PLAYLIST_ITEMS.filter((p) => match(p.title) || match(p.description));
  return { top: artists[0] || songs[0] || null, songs: songs.length ? songs : SONGS.slice(0, 10), albums, artists, playlists };
}

const artistsOf = (s) => (s.artists || []).map((a) => a.name).join(', ');

export function album(id) {
  const a = ALBUM_ITEMS.find((x) => x.id === id) || ALBUM_ITEMS[0];
  const tracks = SONGS.filter((s) => s.album.id === a.id);
  const total = tracks.reduce((n, t) => n + t.seconds, 0);
  return { kind: 'album', id: a.id, title: a.title, subtitle: `Album • ${a.year} • ${tracks.length} songs • ${Math.round(total / 60)} minutes`, artists: a.artists, thumb: a.thumb, tracks, sections: [] };
}

export function artist(id) {
  const a = ARTIST_ITEMS.find((x) => x.id === id) || ARTIST_ITEMS[0];
  const own = SONGS.filter((s) => s.artists[0].name === a.title);
  return {
    kind: 'artist', id: a.id, title: a.title, subtitle: a.subtitle.replace('Artist • ', ''), thumb: a.thumb,
    description: `${a.title} is a made-up band in Sydify's demo mode.`,
    sections: [
      { title: 'Top songs', layout: 'list', items: own.slice(0, 5) },
      { title: 'Albums and singles', layout: 'cards', items: ALBUM_ITEMS.filter((x) => x.artists[0].name === a.title).concat(ALBUM_ITEMS.slice(0, 3)) },
      { title: 'Fans also like', layout: 'cards', items: ARTIST_ITEMS.filter((x) => x.id !== a.id).slice(0, 6) }
    ]
  };
}

export function playlist(id) {
  const p = PLAYLIST_ITEMS.find((x) => x.id === id || x.id === 'VL' + id || 'VL' + x.id === id) || PLAYLIST_ITEMS[0];
  const tracks = p.titles.map(song).filter(Boolean);
  return { kind: 'playlist', id: p.id, title: p.title, subtitle: `Playlist • ${tracks.length} songs`, description: p.description, thumb: p.thumb, tracks };
}

export function upNext(videoId) {
  const s = SONGS.find((x) => x.videoId === videoId) || SONGS[1];
  return mixFor(s);
}

// Lines written for the demo; every song uses the same made-up verse
const LINES = [
  'Folded the map into a paper plane', 'Let it drift above the evening train', 'Every window holds a little light', 'Counting satellites to pass the night',
  'Paper satellites, tell me where you go', 'Carry all the words I never said out loud', 'Paper satellites, circle round me slow', 'I will find you when the sky comes down',
  'Static on the radio again', 'Humming every chorus we forgot', 'Streetlights spelling out your name', 'Somewhere past the parking lot',
  'Paper satellites, tell me where you go', 'Carry all the words I never said out loud', 'Paper satellites, circle round me slow', 'I will find you when the sky comes down'
];

// Made-up lyrics in time with the song: an intro and an instrumental break (gaps), the chorus written once with all
// of its times (as LRC files often do)
export function lyrics(s) {
  const step = Math.max(6, Math.floor((s?.seconds || 220) / (LINES.length + 6)));
  const at = (t) => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}.00]`;
  const time = (i) => 8 + i * step + (i >= 8 ? 3 * step : 0); // three lines' worth of break after the second verse
  const chorus = new Map();
  const out = ['[ti:Demo]', '[offset:0]'];
  LINES.forEach((l, i) => {
    if (chorus.has(l)) chorus.get(l).push(time(i));
    else chorus.set(l, [time(i)]);
  });
  for (const [l, times] of chorus) out.push(times.map(at).join('') + ' ' + l);
  out.push(at(time(7) + step)); // the break: an empty line
  return { synced: out.join('\n'), source: 'Sydify demo' };
}

export function seconds(videoId) {
  return SONGS.find((x) => x.videoId === videoId)?.seconds || 220;
}

// Silent audio of a song's length (8 kHz, 8-bit mono WAV), so the player and its progress bar work
const wavCache = new Map();
export function silentWav(videoId) {
  const secs = seconds(videoId);
  if (!wavCache.has(secs)) {
    const rate = 8000;
    const n = rate * secs;
    const buf = Buffer.alloc(44 + n, 128);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + n, 4);
    buf.write('WAVEfmt ', 8);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(rate, 24);
    buf.writeUInt32LE(rate, 28);
    buf.writeUInt16LE(1, 32);
    buf.writeUInt16LE(8, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(n, 40);
    wavCache.set(secs, buf);
  }
  return wavCache.get(secs);
}

export const songs = SONGS;
export const playlists = PLAYLIST_ITEMS;
export const findSong = song;
