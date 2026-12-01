// Lyrics kept on this PC, so a song's words show at once the next time and with no connection. One JSON file in the
// app's data folder, beside the library (store.mjs), written a moment after a change.
//
// It holds the last 1000 songs looked up. The lyrics of downloaded songs are never dropped, so a download sings along
// offline too. "No lyrics" is kept for three days only: LRCLIB and YouTube Music add lyrics all the time.
import fs from 'node:fs';
import path from 'node:path';

const VERSION = 1; // bump when the shape of a stored entry changes: older files are then ignored
const MAX = 1000;
const NONE_FOR_MS = 3 * 24 * 3600 * 1000;

let file = null;
let entries = new Map(); // videoId -> { at, value } in least recently used first order
let timer = null;

export function load(dir) {
  file = path.join(dir, 'lyrics-cache.json');
  entries = new Map();
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.version === VERSION && Array.isArray(saved.entries)) entries = new Map(saved.entries);
  } catch {}
}

// The stored lyrics (null: the song has none), or undefined when there's nothing usable stored
export function get(videoId) {
  const e = entries.get(videoId);
  if (!e) return undefined;
  if (e.value == null && Date.now() - e.at > NONE_FOR_MS) {
    entries.delete(videoId);
    return undefined;
  }
  entries.delete(videoId); // most recently used last
  entries.set(videoId, e);
  return e.value;
}

// keep: video ids never dropped (the downloads)
export function set(videoId, value, keep) {
  entries.delete(videoId);
  entries.set(videoId, { at: Date.now(), value: value ?? null });
  if (entries.size > MAX) {
    for (const id of entries.keys()) {
      if (entries.size <= MAX) break;
      if (!keep?.has(id)) entries.delete(id);
    }
  }
  save();
}

function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!file) return;
    try {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, entries: [...entries] }));
      fs.renameSync(tmp, file);
    } catch {}
  }, 1500);
}
