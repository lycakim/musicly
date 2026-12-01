<p align="center">
  <img src="desktop/assets/icon.png" width="96" alt="Sydify">
</p>

<h1 align="center">Sydify</h1>

<p align="center">
  A free music player for Windows and Android with music from YouTube Music. No ads, no account needed.<br>
  Comes as a desktop app, an Android app and a keyboard-only terminal version.
</p>

<p align="center">
  <a href="https://github.com/devsyd11/sydify/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="#sydify-for-android"><b>Android</b></a>
  &nbsp;·&nbsp;
  <a href="desktop/README.md">Desktop app</a>
  &nbsp;·&nbsp;
  <a href="cli/README.md">Terminal version</a>
</p>

<p align="center">
  <img src="docs/screenshots/desktop-home.png" width="900" alt="Sydify for Windows: Home with the Now playing panel">
</p>

## Sydify for Windows

- **Home** with your quick picks, mixes, new releases and charts.
- **Search** with suggestions as you type, then songs, albums, artists and playlists.
- **Album, artist, playlist and mix pages** with big banners, play, shuffle and download all.
- **A Now playing panel** with the album art, lyrics synced to the song (from LRCLIB or YouTube Music), the artist and what plays next.
- **A lyrics view** (Ctrl+L): only the words, large, on the colour of the song's artwork; also in the mini player and offline for downloads.
- **Full-screen Now playing**, a queue that keeps going with similar songs, shuffle, repeat and volume levelling.
- **Your library:** liked songs and your own playlists, saved on your PC.
- **Downloads** that play with no internet.
- **Windows extras:** media keys and the Windows media pop-up, playing on from the tray, an always-on-top mini player,
  and an optional start with Windows.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-mix.png" alt="A mix page with its big banner"><p align="center"><sub>Mixes with big banners</sub></p></td>
    <td width="50%"><img src="docs/screenshots/desktop-album.png" alt="An album page"><p align="center"><sub>Album pages</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-nowplaying.png" alt="Now playing with synced lyrics and up next"><p align="center"><sub>Now playing with synced lyrics</sub></p></td>
    <td width="50%"><img src="docs/screenshots/desktop-artist.png" alt="An artist page"><p align="center"><sub>Artist pages</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-search.png" alt="Search results"><p align="center"><sub>Search</sub></p></td>
    <td width="50%" align="center"><img src="docs/screenshots/desktop-mini.png" width="380" alt="The always-on-top mini player"><p align="center"><sub>Always-on-top mini player</sub></p></td>
  </tr>
</table>

**Needs:** Windows 10 or 11, 64-bit.

**Install:** download `Sydify-Setup-1.0.0.exe` from [Releases](https://github.com/devsyd11/sydify/releases/latest) and run
it. The installer isn't code-signed yet, so Windows shows an "unknown publisher" warning: choose **More info**, then
**Run anyway**.

## Sydify in the terminal

<p align="center">
  <img src="docs/screenshots/cli-home.png" width="900" alt="Sydify in the terminal: Home with the Now playing panel">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/cli-lyrics.png" alt="Synced lyrics in the terminal"><p align="center"><sub>Synced lyrics</sub></p></td>
    <td width="50%"><img src="docs/screenshots/cli-search.png" alt="Search in the terminal"><p align="center"><sub>Search</sub></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/cli-queue.png" alt="The queue in the terminal"><p align="center"><sub>Queue</sub></p></td>
    <td width="50%"><img src="docs/screenshots/cli-help.png" alt="All keys"><p align="center"><sub>All keys (press ?)</sub></p></td>
  </tr>
</table>

The same music, keyboard only: Home, search, lists, a queue, synced lyrics and album art drawn in coloured blocks.
It shares liked songs, playlists, downloads and sign-in with the desktop app. Needs Node.js 20+ and VLC.

```
cd cli
npm install
sydify.cmd
```

See [cli/README.md](cli/README.md) for all keys.

## Sydify for Android

The same Sydify on your phone, in the same ink and mint colors:

- **Home** with your quick picks as tiles, mixes, new releases and charts.
- **Search** with suggestions as you type and recent searches, then a top result, songs, artists, albums and playlists.
- **Album, artist and playlist pages** with big banners, play, shuffle and an artist's radio.
- **A full player** with lyrics and what plays next, a mini player above the tabs, and a song's menu: play next, add to
  queue, radio, download, go to the artist or album, share.
- **Plays in the background**, with controls in the notification shade and on the lock screen.
- **Your library** when you sign in: liked songs, playlists, albums and artists. **Downloads** play with no internet.

**Needs:** Android 8.0 or later.

**Install:** download `Sydify-Android-<version>-arm64.apk` from [Releases](https://github.com/devsyd11/sydify/releases/latest)
on your phone (`-arm32` for older 32-bit phones) and open it. Android asks you to allow installing apps from your browser
or Files app the first time.

The Android app is in [android/](android): it's built on [SydTube](https://github.com/devsyd11/sydtube)'s phone app
and uses its player. It doesn't share its library with the Windows app.

<sub>The screenshots use Sydify's demo mode, with made-up artists, songs, covers and lyrics. Try it yourself:
`SYD_DEMO=1` for the app, `SYDIFY_DEMO=1` for the terminal version.</sub>

## Signing in

Signing in is optional. Sydify plays without an account wherever YouTube allows it. If YouTube asks a connection to
"sign in to confirm you're not a bot", Sydify offers a code sign-in that you approve on google.com/device: your password
never goes through Sydify. Sydify never tries to get around YouTube's checks.

## Build from source

```
cd desktop
npm install
npm start          # run it
npm run dist       # build desktop/dist/Sydify-Setup-<version>.exe
```

The Android app needs JDK 17 and the Android SDK:

```
cd android
gradlew assembleStsydifyRelease   # or assembleStsydifyDebug
```

The APKs land in `android/smarttubetv/build/outputs/apk/stsydify/release/` (arm64, armeabi-v7a, x86 and universal).
To sign them with your key, put a `keystore.properties` in `android/` (`storeFile`, `storePassword`, `keyAlias`,
`keyPassword`). It's ignored by git.

`android/` is SydTube's Android project, added with `git subtree`. To bring in SydTube's latest fixes:

```
git subtree pull --prefix=android https://github.com/devsyd11/sydtube.git main --squash
```

## Updates and releases

The installed app updates itself: it checks this repo's releases on start and every few hours, downloads a new version in
the background and installs it when you restart Sydify. You can turn this off in **Settings → Automatic updates**.

To release a new version:

1. Push your changes.
2. On GitHub, open **Releases → Draft a new release**, create a tag such as `v1.0.1` and publish it.
3. The [Build installer](.github/workflows/release.yml) workflow builds `Sydify-Setup-1.0.1.exe` and attaches it to the
   release, with the `latest.yml` file the updater reads. Installed copies pick it up within a few hours.
4. The same workflow builds the Android app and attaches `Sydify-Android-<version>-arm64.apk` and `-arm32.apk`. The
   Android app has its own version: when it changed, raise `versionName` and `versionCode` of `stsydify` in
   `android/smarttubetv/build.gradle` before tagging, or phones won't offer it as an update. It signs them with the key in
   the repository secrets
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`: always the same
   key, or phones won't install the new version as an update.

## Privacy

Sydify has no accounts, servers, analytics or ads of its own. See [PRIVACY.md](PRIVACY.md).

## Credits and license

- [YouTube.js](https://github.com/LuanRT/YouTube.js) (MIT) talks to YouTube Music.
- Lyrics come from [LRCLIB](https://lrclib.net) and, on Windows and Android, YouTube Music.
- Skips of non-music parts in music videos come from [SponsorBlock](https://sponsor.ajay.app) (data under CC BY-NC-SA 4.0).
- Fonts: Inter and Space Grotesk, under the SIL Open Font License.
- The terminal version plays sound through [VLC](https://www.videolan.org).
- The Android app is built on [SydTube](https://github.com/devsyd11/sydtube) and [SmartTube](https://github.com/yuliskov/SmartTube)
  by Yuriy Liskov (MIT).

Sydify is released under the [MIT License](LICENSE).

Sydify is not affiliated with or endorsed by YouTube, Google or Spotify. YouTube and YouTube Music are trademarks of
Google LLC. Use Sydify in line with the laws and the terms that apply to you.
