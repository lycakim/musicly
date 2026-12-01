// Lyrics: loaded once per song (the main process keeps them on this PC too, see lyricscache.mjs), and LyricsView,
// which shows them in the Now playing screen, the lyrics view and the right panel's card.
'use strict';

const Lyrics = (() => {
  const cache = new Map(); // videoId -> Promise<{ lines?, plain?, source?, none?, error? }>
  const GAP_MIN = 4; // seconds: a shorter pause between lines gets no ♪ row

  // One LRC line: its times ([mm:ss.xx], several when the line comes back, [h:mm:ss.xx] in long files) and its words
  // without the per-word times of enhanced LRC (<mm:ss.xx>)
  function lrcLine(raw, offset, out) {
    let rest = raw.trim();
    const times = [];
    let m;
    while ((m = /^\[([^\]]*)\]/.exec(rest))) {
      const tag = m[1].trim();
      rest = rest.slice(m[0].length);
      let t = /^(\d+):(\d+):(\d+)(?:\.(\d+))?$/.exec(tag);
      if (t) times.push(+t[1] * 3600 + +t[2] * 60 + +t[3] + (t[4] ? +('0.' + t[4]) : 0));
      else if ((t = /^(\d+):(\d+)(?:[.:](\d+))?$/.exec(tag))) times.push(+t[1] * 60 + +t[2] + (t[3] ? +('0.' + t[3]) : 0));
      else if ((t = /^offset:\s*([+-]?\d+)$/i.exec(tag))) offset.ms = +t[1];
      else return; // [ar:], [ti:] and the like: about the file, not words
    }
    const text = rest.replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').replace(/\s+/g, ' ').trim();
    for (const t of times) out.push({ t, text });
  }

  // Sorted lines, a ♪ row for each long instrumental part (one before the first line when the song starts with one)
  function finish(raw, offsetMs) {
    const shift = (offsetMs || 0) / 1000; // a positive offset shows the lines earlier
    const sorted = raw
      .map((l) => ({ t: Math.max(0, l.t - shift), text: l.text || '', gap: !!l.gap || !String(l.text || '').replace(/♪/g, '').trim() }))
      .sort((a, b) => a.t - b.t);
    const lines = [];
    sorted.forEach((l, i) => {
      if (!l.gap) return lines.push({ t: l.t, text: l.text });
      const next = sorted.slice(i + 1).find((x) => !x.gap);
      // Only a pause long enough to notice, and one row per pause
      if ((!next || next.t - l.t >= GAP_MIN) && !(lines.length && lines[lines.length - 1].gap)) lines.push({ t: l.t, text: '', gap: true });
    });
    while (lines.length && lines[0].gap) lines.shift();
    if (!lines.length) return null;
    if (lines[0].t >= 5) lines.unshift({ t: 0, text: '', gap: true }); // the intro
    return lines;
  }

  function parse(l) {
    if (!l) return { none: true };
    if (l.lines) {
      const lines = finish(l.lines);
      if (lines) return { lines, source: l.source };
    }
    if (l.synced) {
      const raw = [];
      const offset = { ms: 0 };
      for (const line of l.synced.split('\n')) lrcLine(line, offset, raw);
      const lines = finish(raw, offset.ms);
      if (lines) return { lines, source: l.source };
    }
    if (l.text) return { plain: l.text.split('\n'), source: l.source };
    return { none: true };
  }

  function get(song) {
    const id = song?.videoId || song?.id;
    if (!id) return Promise.resolve({ none: true });
    if (!cache.has(id)) {
      const p = syd.yt.lyrics(song).then(parse).then((l) => {
        if (l.none) cache.delete(id); // asked again next time (the main process remembers "none" for a while)
        return l;
      }).catch((e) => {
        cache.delete(id); // a network hiccup: try again next time
        return { error: e?.message || 'error' };
      });
      cache.set(id, p);
    }
    return cache.get(id);
  }

  // Index of the line being sung at time t (seconds), -1 before the first. A line counts from a quarter of a second
  // before its time: the eye has to get there before the voice does.
  function indexAt(lines, t) {
    let lo = 0;
    let hi = lines.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].t <= t + 0.25) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return idx;
  }

  function sourceText(l) {
    return l?.source ? `Lyrics from ${l.source}${l.lines ? ', synced to the song' : ''}` : '';
  }

  return { get, parse, indexAt, sourceText };
})();

// Shows a song's lyrics in a box and keeps the line being sung lit and in view.
//   LyricsView.mount(box, song, { window: 5, onLoad: (lyrics) => … })
// window: the right panel's card, only that many lines from the one being sung, no scrolling.
// Otherwise every line, scrolled so the line being sung sits a third of the way down. Scrolling by hand stops that
// until "Back to current line" is clicked, a line is clicked or the song is moved to another point.
// It follows the song on every frame (timeupdate comes only four times a second) and stops by itself once the box
// has left the page.
const LyricsView = (() => {
  function mount(box, song, opts = {}) {
    const st = { lines: null, idx: -2, following: true, seen: false, frames: 0, dead: false };
    box.classList.add('ly');
    box.classList.toggle('ly-window', !!opts.window);
    const audio = Player.audio;

    const back = opts.window ? null : h('button.ly-back', { type: 'button', hidden: true, on: { click: () => follow(true) } }, icon('down'), 'Back to current line');

    function follow(on) {
      st.following = on;
      if (back) back.hidden = on || !st.lines;
      if (on) draw(true);
    }

    const userScroll = () => { if (st.lines && st.following) follow(false); };
    const onKey = (e) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) userScroll(); };
    const onPointer = (e) => { if (e.target === box) userScroll(); }; // the scroll bar
    const onSeek = () => { if (!st.following) follow(true); };
    if (!opts.window) {
      box.addEventListener('wheel', userScroll, { passive: true });
      box.addEventListener('touchmove', userScroll, { passive: true });
      box.addEventListener('keydown', onKey);
      box.addEventListener('pointerdown', onPointer);
      audio.addEventListener('seeking', onSeek);
    }

    function stop() {
      st.dead = true;
      audio.removeEventListener('seeking', onSeek);
    }

    function message(text, retry) {
      box.classList.remove('plain');
      box.replaceChildren(h('div.ly-msg', h('p', text), retry && h('button.btn', { type: 'button', on: { click: retry } }, 'Try again')));
    }

    function lineEl(ln) {
      if (ln.gap) return h('div.ly-gap', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
      return h('button.ly-line', { type: 'button', on: { click: () => { Player.seek(ln.t); follow(true); } } }, ln.text);
    }

    // Lights the line being sung; force: draw again even on the same line (just loaded, back to following)
    function draw(force) {
      if (!st.lines) return;
      const idx = Lyrics.indexAt(st.lines, audio.currentTime);
      if (idx === st.idx && !force) return;
      st.idx = idx;
      if (opts.window) {
        // From the line before the one being sung; the ♪ rows only while their pause lasts
        const start = Math.max(0, idx - 1);
        const shown = [];
        for (let i = start; i < st.lines.length && shown.length < opts.window; i++) {
          if (st.lines[i].gap && i !== idx) continue;
          shown.push(i);
        }
        box.replaceChildren(...shown.map((i) => {
          const el = lineEl(st.lines[i]);
          el.classList.add(i < idx ? 'past' : i === idx ? 'now' : 'next');
          if (i === idx) el.setAttribute('aria-current', 'true');
          return el;
        }));
        return;
      }
      [...box.children].forEach((el, i) => {
        el.classList.toggle('past', i < idx);
        el.classList.toggle('now', i === idx);
        if (i === idx) el.setAttribute('aria-current', 'true');
        else el.removeAttribute('aria-current');
      });
      if (st.following) {
        const el = box.children[Math.max(0, idx)];
        if (el) box.scrollTo({ top: el.offsetTop - box.clientHeight * (opts.anchor ?? 0.35), behavior: force ? 'auto' : 'smooth' });
      }
    }

    function frame() {
      if (st.dead) return;
      if (box.isConnected) st.seen = true;
      else if (st.seen || ++st.frames > 600) return stop(); // gone from the page (or never put on it)
      if (box.offsetParent !== null) draw(false); // not while hidden
      requestAnimationFrame(frame);
    }

    async function load() {
      st.lines = null;
      st.idx = -2;
      if (back) back.hidden = true;
      box.replaceChildren(h('div.ly-msg', h('p.muted', 'Loading lyrics…')));
      const l = await Lyrics.get(song);
      if (st.dead || Player.current()?.videoId !== song.videoId) return;
      opts.onLoad?.(l);
      box.classList.toggle('plain', !!l.plain);
      if (l.lines) {
        st.lines = l.lines;
        if (!opts.window) box.replaceChildren(...st.lines.map(lineEl));
        requestAnimationFrame(() => draw(true));
      } else if (l.plain) {
        const words = l.plain.filter((t, i, a) => t || (a[i - 1] && a[i + 1])); // no runs of empty lines
        const shown = opts.window ? words.filter(Boolean).slice(0, 6) : words;
        box.replaceChildren(...shown.map((t) => h('p.ly-plain', t || ' ')));
      } else if (l.error) {
        message("Couldn't load lyrics. Check your connection and try again.", load);
      } else {
        message('No lyrics for this song yet.');
      }
    }

    if (back) {
      // Beside the box, so it stays put while the lines scroll
      requestAnimationFrame(() => { if (!back.isConnected && box.parentNode) box.after(back); });
    }
    load();
    requestAnimationFrame(frame);
    return { back, stop };
  }

  return { mount };
})();
