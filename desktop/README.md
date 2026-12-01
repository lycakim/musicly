# Sydify for Windows

Sydify is a desktop music app for Windows that plays music from YouTube Music, in SydTube's mint and ink colors.

- **Home:** your quick picks and mixes, new releases and charts.
- **Search:** suggestions as you type (Ctrl+K), then a top result, songs, albums, artists and playlists.
- **Album, artist and playlist pages**, with play, shuffle and download all.
- **Player:** a queue with shuffle and repeat, more similar songs when the queue runs out, and volume levelling.
- **Now playing:** large album art, lyrics synced to the song (from LRCLIB or YouTube Music) and an Up next list.
- **Lyrics view** (the lyrics button or Ctrl+L): only the words, large, on the colour of the song's artwork. Click a line to
  go to it; scroll and it stops following until you click "Back to current line". Lyrics are kept on your PC, so
  downloaded songs have them offline, and the mini player shows the line being sung.
- **Library:** liked songs and your own playlists, saved on this PC, plus your YouTube Music library when you sign in.
- **Downloads:** songs saved as .m4a files that play with no internet.
- **Windows:**
  - Media keys and the Windows media pop-up.
  - Keeps playing in the tray when you close the window.
  - An always-on-top mini player.
  - Optionally starts with Windows.

Signing in is optional. If YouTube asks a connection to "sign in to confirm you're not a bot", the app offers the
code sign-in: you approve it on google.com/device, and your password never goes through the app.

## Build

Needs Node.js 20 or later.

```
cd desktop
npm install
npm start          # run it
npm run dist       # build dist/Sydify-Setup-<version>.exe
```

The installer isn't code-signed, so Windows shows an "unknown publisher" warning the first time it runs.

## How it works

| Part | File |
| --- | --- |
| Window, tray, mini player, downloads, lyrics and the `sydaudio:` protocol that streams songs in 2 MB pieces | `src/main/main.mjs` |
| Lyrics kept on this PC | `src/main/lyricscache.mjs` |
| YouTube Music: browsing, sign-in and the audio stream | `src/main/yt.mjs` (uses [YouTube.js](https://github.com/LuanRT/YouTube.js)) |
| PO tokens for YouTube's web players, from YouTube's own check script in a hidden window | `src/main/potoken.mjs` |
| Settings, liked songs, playlists and downloads list, kept in one JSON file in the app's data folder | `src/main/store.mjs` |
| The window's screens, player and controls | `src/renderer/` |

For playback the app asks YouTube the same way SydTube on Android does: as one YouTube app after another (VR,
visionOS, the TV apps, iOS, then the web players), starting with the one that worked last. For the web players it runs
YouTube's own check script, unchanged, in a hidden window with no internet of its own, and sends the PO token it makes,
as YouTube's website does. When YouTube still refuses without an account, it asks you to sign in. It never fakes or
gets around YouTube's checks.

## Credits

- [YouTube.js](https://github.com/LuanRT/YouTube.js) (MIT).
- Lyrics from [LRCLIB](https://lrclib.net) and YouTube Music.
- Skips of non-music parts in music videos from [SponsorBlock](https://sponsor.ajay.app).
- Fonts: Inter and Space Grotesk, under the SIL Open Font License (`src/renderer/fonts`).

Sydify is not affiliated with or endorsed by YouTube or Google.
