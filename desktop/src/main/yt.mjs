// YouTube Music for Sydify: browsing (home, search, albums, artists, playlists, up next, lyrics), sign-in with
// a code (OAuth device flow, approved by the user on Google's page) and the audio stream of a song.
//
// Playback asks YouTube the way SydTube on Android does: as one YouTube app after another (VR, visionOS, the TV apps,
// iOS, then the web players), starting with the one that worked last. The web players send PO tokens made by YouTube's
// own check script (potoken.mjs), as SydTube does. When YouTube still answers "Sign in to confirm you're not a bot",
// the app tells the user and offers sign-in: it never tries to get around that check.
import { Innertube, Platform, UniversalCache, Log, Constants } from 'youtubei.js';
import fs from 'node:fs';
import path from 'node:path';

Log.setLevel(Log.Level.NONE);

// Runs YouTube's own player script to turn a stream's scrambled signature into a working link
Platform.shim.eval = async (data, env) => {
  const props = [];
  if (env.n) props.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
  if (env.sig) props.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
  return new Function(`${data.output}\nreturn { ${props.join(', ')} }`)();
};

let yt = null;
let credFile = null;
let authListener = null;
const streamCache = new Map(); // videoId -> { url, mime, length, userAgent, expires }

export async function init(userDataDir, onAuth) {
  credFile = path.join(userDataDir, 'youtube-credentials.json');
  authListener = onAuth;
  yt = await Innertube.create({ cache: new UniversalCache(true, path.join(userDataDir, 'yt-cache')) });
  yt.session.on('auth', ({ credentials }) => {
    saveCredentials(credentials);
    authListener?.({ state: 'signed-in' });
  });
  yt.session.on('update-credentials', ({ credentials }) => saveCredentials(credentials));
  yt.session.on('auth-pending', (d) => authListener?.({ state: 'pending', url: d.verification_url, code: d.user_code }));
  yt.session.on('auth-error', (e) => authListener?.({ state: 'error', message: e?.message || String(e) }));
  const saved = readCredentials();
  if (saved) {
    try {
      await yt.session.signIn(saved);
    } catch {
      // expired or revoked: stay signed out
    }
  }
  return status();
}

function saveCredentials(c) {
  try {
    fs.writeFileSync(credFile, JSON.stringify(c), { mode: 0o600 });
  } catch {}
}

function readCredentials() {
  try {
    return JSON.parse(fs.readFileSync(credFile, 'utf8'));
  } catch {
    return null;
  }
}

export function status() {
  return { signedIn: !!yt?.session?.logged_in };
}

export async function signIn() {
  // Resolves when the user approves on google.com/device; the code arrives through the 'pending' event
  await yt.session.signIn();
  streamCache.clear();
  return status();
}

export async function signOut() {
  try {
    await yt.session.signOut();
  } catch {}
  try {
    fs.unlinkSync(credFile);
  } catch {}
  streamCache.clear();
  return status();
}

// region Normalising YouTube's answers into plain objects for the window

const txt = (t) => (t == null ? '' : typeof t === 'string' ? t : t.text ?? t.toString?.() ?? '');

function bestThumb(t) {
  if (!t) return '';
  let list = Array.isArray(t) ? t : t.contents || t.thumbnails || t.thumbnail || [];
  if (!Array.isArray(list)) list = [list];
  if (list[0]?.contents) list = list[0].contents;
  let best = null;
  for (const x of list) if (x?.url && (!best || (x.width || 0) > (best.width || 0))) best = x;
  if (!best) return '';
  let url = best.url;
  // Square art: ask Google's image server for a sharp 544px version
  url = url.replace(/=w\d+-h\d+(-[a-z0-9-]+)?$/i, '=w544-h544-l90-rj');
  return url.startsWith('//') ? 'https:' + url : url;
}

function runsOf(t) {
  return (t && Array.isArray(t.runs) ? t.runs : []).map((r) => ({
    text: r.text,
    browseId: r.endpoint?.payload?.browseId,
    videoId: r.endpoint?.payload?.videoId,
    pageType: r.endpoint?.payload?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType
  }));
}

function peopleAndAlbum(runs) {
  const artists = [];
  let album = null;
  for (const r of runs) {
    if (!r.browseId) continue;
    if (r.browseId.startsWith('UC') || r.pageType === 'MUSIC_PAGE_TYPE_ARTIST' || r.pageType === 'MUSIC_PAGE_TYPE_USER_CHANNEL') {
      artists.push({ name: r.text, id: r.browseId });
    } else if (r.browseId.startsWith('MPRE') || r.pageType === 'MUSIC_PAGE_TYPE_ALBUM') {
      album = { name: r.text, id: r.browseId };
    }
  }
  return { artists, album };
}

const KIND = { song: 'song', video: 'song', album: 'album', single: 'album', ep: 'album', playlist: 'playlist', artist: 'artist', library_artist: 'artist', endpoint: 'other' };

export function item(i) {
  if (!i) return null;
  const type = i.type;
  if (type === 'MusicTwoRowItem') {
    const p = i.endpoint?.payload || {};
    const runs = runsOf(i.subtitle);
    const { artists } = peopleAndAlbum(runs);
    const kind = KIND[i.item_type] || (p.videoId ? 'song' : 'playlist');
    return {
      kind,
      id: kind === 'song' ? p.videoId || i.id : p.browseId || i.id,
      videoId: p.videoId,
      playlistId: p.playlistId,
      title: txt(i.title),
      subtitle: txt(i.subtitle),
      artists,
      thumb: bestThumb(i.thumbnail),
      round: kind === 'artist'
    };
  }
  if (type === 'MusicResponsiveListItem') {
    const cols = (i.flex_columns || []).map((c) => c.title);
    const runs = cols.slice(1).flatMap(runsOf);
    let { artists, album } = peopleAndAlbum(runs);
    if (!artists.length && Array.isArray(i.artists)) artists = i.artists.map((a) => ({ name: a.name, id: a.channel_id }));
    if (!artists.length && i.author) artists = [{ name: i.author.name || txt(i.author), id: i.author.channel_id }];
    if (!album && i.album) album = { name: i.album.name, id: i.album.id };
    const kind = KIND[i.item_type] || (i.id && i.id.length === 11 ? 'song' : 'playlist');
    const fixed = (i.fixed_columns || []).map((c) => txt(c.title)).filter(Boolean);
    const duration = i.duration?.text || fixed.find((x) => /^\d+:\d\d/.test(x)) || (runs.find((r) => /^\d+:\d\d(:\d\d)?$/.test(r.text || ''))?.text) || '';
    const subtitle = cols.slice(1).map(txt).filter(Boolean).join(' • ');
    const browse = i.endpoint?.payload?.browseId || i.overlay?.content?.endpoint?.payload?.browseId;
    return {
      kind,
      id: kind === 'song' ? i.id : browse || i.id,
      videoId: kind === 'song' ? i.id : undefined,
      title: txt(i.title) || txt(cols[0]),
      subtitle,
      artists,
      album,
      duration,
      seconds: i.duration?.seconds || toSeconds(duration),
      thumb: bestThumb(i.thumbnail || i.thumbnails),
      round: kind === 'artist',
      index: txt(i.index)
    };
  }
  if (type === 'PlaylistPanelVideo') {
    const runs = runsOf(i.short_byline || i.long_byline);
    const { artists, album } = peopleAndAlbum(runsOf(i.long_byline));
    return {
      kind: 'song',
      id: i.video_id,
      videoId: i.video_id,
      title: txt(i.title),
      subtitle: txt(i.short_byline) || runs.map((r) => r.text).join(''),
      artists: artists.length ? artists : (i.artists || []).map((a) => ({ name: a.name, id: a.channel_id })),
      album,
      duration: i.duration?.text || '',
      seconds: i.duration?.seconds || toSeconds(i.duration?.text),
      thumb: bestThumb(i.thumbnail)
    };
  }
  return null;
}

function toSeconds(d) {
  if (!d) return 0;
  return String(d).split(':').reduce((a, b) => a * 60 + (parseInt(b, 10) || 0), 0);
}

const items = (list) => (list || []).map(item).filter((x) => x && x.title);

function shelves(sections) {
  const out = [];
  for (const s of sections || []) {
    const contents = s.contents || s.items;
    if (!Array.isArray(contents) || !contents.length) continue;
    const list = items(contents);
    if (!list.length) continue;
    out.push({
      title: txt(s.header?.title) || txt(s.title) || '',
      strapline: txt(s.header?.strapline),
      layout: s.type === 'MusicShelf' || s.type === 'MusicPlaylistShelf' ? 'list' : 'cards',
      items: list,
      more: s.header?.more_content?.endpoint?.payload?.browseId || s.bottom_endpoint?.payload?.browseId || s.endpoint?.payload?.browseId
    });
  }
  return out;
}

// endregion

// region Pages

export async function home() {
  const [feed, explore] = await Promise.all([yt.music.getHomeFeed(), yt.music.getExplore().catch(() => null)]);
  const sections = shelves(feed.sections);
  // The home feed's next page often comes back empty: Explore adds new releases, charts and more
  if (explore) {
    for (const s of shelves(explore.sections)) if (!sections.some((x) => x.title === s.title)) sections.push(s);
  }
  return { sections };
}

export async function suggestions(q) {
  if (!q) return [];
  const res = await yt.music.getSearchSuggestions(q);
  const out = [];
  for (const sec of res || []) {
    for (const c of sec.contents || []) {
      if (c.type === 'SearchSuggestion') out.push({ kind: 'query', text: txt(c.suggestion) });
      else {
        const it = item(c);
        if (it) out.push(it);
      }
    }
  }
  return out.slice(0, 10);
}

export async function search(q) {
  const filtered = async (type) => {
    try {
      const r = await yt.music.search(q, { type });
      return items((r.contents || []).flatMap((c) => c.contents || []));
    } catch {
      return [];
    }
  };
  const [all, songs, albums, artists, playlists] = await Promise.all([
    yt.music.search(q).catch(() => null),
    filtered('song'),
    filtered('album'),
    filtered('artist'),
    filtered('playlist')
  ]);
  let top = null;
  const card = all?.contents?.find((c) => c.type === 'MusicCardShelf');
  if (card) {
    const p = card.on_tap?.payload || card.title?.endpoint?.payload || {};
    const sub = txt(card.subtitle);
    const kindWord = sub.split('•')[0].trim().toLowerCase();
    const kind = p.videoId ? 'song' : kindWord.includes('artist') ? 'artist' : kindWord.includes('playlist') ? 'playlist' : 'album';
    top = {
      kind,
      id: p.videoId || p.browseId,
      videoId: p.videoId,
      title: txt(card.title),
      subtitle: sub,
      thumb: bestThumb(card.thumbnail),
      round: kind === 'artist',
      artists: peopleAndAlbum(runsOf(card.subtitle)).artists
    };
  } else if (artists[0]) {
    top = artists[0];
  }
  return { top, songs: songs.slice(0, 20), albums: albums.slice(0, 12), artists: artists.slice(0, 12), playlists: playlists.slice(0, 12) };
}

export async function album(id) {
  const a = await yt.music.getAlbum(id);
  const h = a.header || {};
  const thumb = bestThumb(h.thumbnail || a.background);
  const sub = [txt(h.subtitle), txt(h.second_subtitle)].filter(Boolean).join(' • ');
  const strap = runsOf(h.strapline_text_one || h.subtitle);
  const artists = peopleAndAlbum(strap).artists;
  const tracks = items(a.contents).map((t, n) => ({
    ...t,
    thumb: t.thumb || thumb,
    artists: t.artists.length ? t.artists : artists,
    album: { name: txt(h.title), id },
    index: t.index || String(n + 1)
  }));
  return {
    kind: 'album',
    id,
    title: txt(h.title),
    subtitle: sub,
    artists,
    description: txt(h.description?.description || h.description),
    thumb,
    playlistId: a.url?.match(/list=([^&]+)/)?.[1],
    tracks,
    sections: shelves(a.sections)
  };
}

export async function artist(id) {
  const a = await yt.music.getArtist(id);
  const h = a.header || {};
  const sections = shelves(a.sections);
  return {
    kind: 'artist',
    id,
    title: txt(h.title),
    subtitle: txt(h.subscription_button?.subscriber_count_text) || txt(h.subscription_button?.subscriber_count) || txt(h.subtitle) || txt(h.monthly_listener_count),
    description: txt(h.description),
    thumb: bestThumb(h.thumbnail),
    sections
  };
}

export async function playlist(id) {
  const browse = id.startsWith('VL') || id.startsWith('MPSP') || id.startsWith('FE') ? id : 'VL' + id;
  const p = await yt.music.getPlaylist(browse.replace(/^VL/, ''));
  const h = p.header || {};
  const tracks = items(p.items || p.contents);
  return {
    kind: 'playlist',
    id,
    title: txt(h.title),
    subtitle: [txt(h.subtitle), txt(h.second_subtitle)].filter(Boolean).join(' • '),
    description: txt(h.description?.description || h.description),
    thumb: bestThumb(h.thumbnail) || tracks[0]?.thumb || '',
    tracks
  };
}

export async function upNext(videoId) {
  const panel = await yt.music.getUpNext(videoId, true);
  return items(panel.contents).filter((t) => t.kind === 'song');
}

export async function plainLyrics(videoId) {
  try {
    const l = await yt.music.getLyrics(videoId);
    return l ? { text: txt(l.description), source: txt(l.footer) } : null;
  } catch {
    return null;
  }
}

// YouTube Music's own lyrics in time with the song, asked for as SydTube on Android does (PhoneLyricsSources
// youTubeMusicTimed): the song's lyrics tab from /next, then that tab as the Android YouTube Music app sees it, the
// only client that is sent the times. youtubei.js's getLyrics gives the words without times. Song rows have them;
// music videos send their lines without times, which reads as none here.
const WEB_REMIX = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250922.03.00', hl: 'en' } };
const ANDROID_MUSIC_VERSION = '7.21.50';
const ANDROID_MUSIC = { client: { clientName: 'ANDROID_MUSIC', clientVersion: ANDROID_MUSIC_VERSION, osName: 'Android', osVersion: '14', androidSdkVersion: 34, hl: 'en', gl: 'US' } };

function findAll(node, key, out = []) {
  if (Array.isArray(node)) for (const n of node) findAll(n, key, out);
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === key) out.push(v);
      findAll(v, key, out);
    }
  }
  return out;
}

async function musicPost(endpoint, body, headers) {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000)
  });
  if (!r.ok) throw new Error('YouTube Music lyrics: HTTP ' + r.status);
  return r.json();
}

// { lines: [{ t: seconds, text, gap? }] }, or null when YouTube Music has no timed lyrics for this song.
// Throws when YouTube Music can't be reached.
export async function timedLyrics(videoId) {
  const next = await musicPost('next', { context: WEB_REMIX, videoId });
  let tab = null;
  for (const t of findAll(next, 'tabRenderer')) {
    const b = t?.endpoint?.browseEndpoint;
    // "unselectable": YouTube Music has no lyrics for this song
    if (b?.browseId && !t.unselectable && JSON.stringify(b).includes('MUSIC_PAGE_TYPE_TRACK_LYRICS')) tab = b;
  }
  if (!tab) return null;
  const body = { context: ANDROID_MUSIC, browseId: tab.browseId };
  if (tab.params) body.params = tab.params;
  const page = await musicPost('browse', body, {
    'User-Agent': `com.google.android.apps.youtube.music/${ANDROID_MUSIC_VERSION} (Linux; U; Android 14) gzip`,
    'X-YouTube-Client-Name': '21',
    'X-YouTube-Client-Version': ANDROID_MUSIC_VERSION,
    'X-Goog-Api-Format-Version': '1',
    'X-Origin': 'https://music.youtube.com'
  });
  const cues = findAll(page, 'timedLyricsModel')[0]?.lyricsData?.timedLyricsData || [];
  const lines = [];
  for (const cue of cues) {
    const ms = Number(cue?.cueRange?.startTimeMilliseconds);
    if (!Number.isFinite(ms)) continue; // a music video's lines come without times
    const text = String(cue.lyricLine || '').trim();
    // A ♪ row only marks an instrumental part
    lines.push(text.replace(/♪/g, '').trim() ? { t: ms / 1000, text } : { t: ms / 1000, text: '', gap: true });
  }
  return lines.some((l) => !l.gap) ? { lines } : null;
}

export async function library() {
  if (!yt.session.logged_in) return null;
  const l = await yt.music.getLibrary();
  return { sections: shelves(l.contents || l.sections || []) };
}

// endregion

// region Audio stream

// SydTube's clients, in its order, that YouTube.js has and that still answer with links to the audio (the plain web,
// mobile web and Android apps now answer with streaming data only, which Sydify can't play)
const PLAY_CLIENTS = ['ANDROID_VR', 'VISIONOS', 'TV', 'TV_SIMPLY', 'IOS', 'YTMUSIC', 'TV_EMBEDDED', 'WEB_EMBEDDED'];
// Signed in: the TV apps first, as they carry the sign-in best (it fixes "please sign in" for that account)
const SIGNED_IN_CLIENTS = ['TV', 'TV_EMBEDDED', 'ANDROID_VR', 'VISIONOS', 'TV_SIMPLY', 'IOS', 'YTMUSIC', 'WEB_EMBEDDED'];
// The web players need PO tokens
const WEB_CLIENTS = new Set(['YTMUSIC', 'WEB_EMBEDDED', 'WEB', 'MWEB']);
let lastClient = null; // the client that worked last: tried first next time

let poTokens = null; // { poToken(identifier), reset() }, from the desktop app; none in tests

/** Lets the app make PO tokens for the web players (potoken.mjs). */
export function setPoTokens(provider) {
  poTokens = provider;
}

// The player request carries a token for the song; the stream's links one for the visitor data. Null when the
// check script can't run: the web players are then tried without one.
async function webTokens(videoId) {
  if (!poTokens) return null;
  try {
    const visitor = yt.session.context?.client?.visitorData;
    if (!visitor) return null;
    const [player, streaming] = await Promise.all([poTokens.poToken(videoId), poTokens.poToken(visitor)]);
    return { player, streaming };
  } catch (e) {
    if (process.env.SYD_CLIENTS) console.log('[potoken]', e.message);
    return null;
  }
}

export class PlaybackError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

async function works(url, length, userAgent) {
  // One byte from the middle: YouTube often serves a song's start but refuses the rest
  const at = Math.max(0, Math.floor((length || 2000000) / 2));
  try {
    const r = await fetch(url, { headers: { Range: `bytes=${at}-${at}`, 'User-Agent': userAgent } });
    return r.status === 206 || r.status === 200;
  } catch {
    return false;
  }
}

export async function stream(videoId, quality = 'high', preferAac = false) {
  const cached = streamCache.get(videoId);
  if (cached && cached.expires > Date.now() && !preferAac) return cached;
  let sawLogin = false;
  let sawBlocked = false;
  let lastReason = '';
  let clients = yt.session.logged_in ? SIGNED_IN_CLIENTS : PLAY_CLIENTS;
  if (lastClient && clients.includes(lastClient)) clients = [lastClient, ...clients.filter((c) => c !== lastClient)];
  if (process.env.SYD_CLIENTS) clients = process.env.SYD_CLIENTS.split(','); // development: try only these
  let pot;
  for (const client of clients) {
    try {
      const web = WEB_CLIENTS.has(client);
      if (web && pot === undefined) pot = await webTokens(videoId);
      const info = await yt.getBasicInfo(videoId, web && pot ? { client, po_token: pot.player } : { client });
      const ps = info.playability_status;
      if (ps?.status !== 'OK') {
        if (ps?.status === 'LOGIN_REQUIRED') sawLogin = true;
        lastReason = txt(ps?.reason) || ps?.status || lastReason;
        continue;
      }
      const formats = (info.streaming_data?.adaptive_formats || []).filter((f) => f.has_audio && !f.has_video);
      if (!formats.length) continue;
      formats.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      if (preferAac) {
        // Downloads: AAC in an .m4a file plays everywhere on Windows
        const aac = formats.filter((f) => (f.mime_type || '').includes('mp4'));
        if (aac.length) formats.splice(0, formats.length, ...aac);
      }
      // Normal: skip the top Opus (biggest) and use AAC 128 or Opus 128; high: the best there is
      const pick = quality === 'normal' ? formats.find((f) => (f.bitrate || 0) < 160000) || formats[formats.length - 1] : formats[0];
      let url = await pick.decipher(yt.session.player);
      if (web && pot) {
        const u = new URL(url);
        u.searchParams.set('pot', pot.streaming);
        url = u.toString();
      }
      const userAgent = Constants.CLIENTS[client]?.USER_AGENT || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
      const length = Number(pick.content_length) || 0;
      if (!(await works(url, length, userAgent))) {
        sawBlocked = true;
        if (web && pot) poTokens?.reset(); // maybe a stale token: make new ones next time
        continue;
      }
      lastClient = client;
      const expire = Number(new URL(url).searchParams.get('expire')) * 1000 || Date.now() + 3 * 3600 * 1000;
      const result = { url, mime: pick.mime_type, length, userAgent, client, bitrate: pick.bitrate, loudnessDb: pick.loudness_db ?? info.player_config?.audio_config?.loudness_db ?? null, expires: expire - 60000 };
      if (!preferAac) streamCache.set(videoId, result);
      return result;
    } catch (e) {
      lastReason = e.message?.split('\n')[0] || lastReason;
    }
  }
  if (sawLogin && !yt.session.logged_in) {
    throw new PlaybackError('SIGNIN', 'YouTube asked to sign in to confirm this is not a bot.');
  }
  if (sawBlocked) throw new PlaybackError('BLOCKED', 'YouTube would not send this song in full.');
  throw new PlaybackError('UNAVAILABLE', lastReason || 'This song is not available.');
}

export function forgetStream(videoId) {
  streamCache.delete(videoId);
}

// endregion
