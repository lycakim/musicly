// The window's only door to the main process: named calls, no Node access in the page.
const { contextBridge, ipcRenderer } = require('electron');

const call = async (name, ...args) => {
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) {
    const e = new Error(r.message);
    e.code = r.code;
    throw e;
  }
  return r.value;
};
const on = (channel) => (cb) => {
  const fn = (_e, ...args) => cb(...args);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('syd', {
  win: {
    minimize: () => call('win:minimize'),
    maximize: () => call('win:maximize'),
    close: () => call('win:close'),
    isMaximized: () => call('win:isMaximized'),
    setFullScreen: (on) => call('win:setFullScreen', on),
    onFullScreen: on('win:fullscreen'),
    onMaximized: on('win:maximized')
  },
  openExternal: (url) => call('open:external', url),
  app: {
    version: () => call('app:version'),
    updateStatus: () => call('update:status'),
    checkForUpdate: () => call('update:check'),
    installUpdate: () => call('update:install'),
    onUpdate: on('update:state'),
    quit: () => call('app:quit')
  },
  yt: {
    status: () => call('yt:status'),
    signIn: () => call('yt:signIn'),
    signOut: () => call('yt:signOut'),
    home: () => call('yt:home'),
    search: (q) => call('yt:search', q),
    suggestions: (q) => call('yt:suggestions', q),
    album: (id) => call('yt:album', id),
    artist: (id) => call('yt:artist', id),
    playlist: (id) => call('yt:playlist', id),
    upNext: (id) => call('yt:upNext', id),
    library: () => call('yt:library'),
    lyrics: (song) => call('yt:lyrics', song),
    artColor: (url) => call('yt:artColor', url),
    skips: (id) => call('yt:skips', id),
    onAuth: on('yt:auth'),
    onReady: on('yt:ready')
  },
  player: {
    prepare: (id) => call('player:prepare', id),
    state: (s) => call('player:state', s),
    lyric: (l) => call('player:lyric', l),
    onCommand: on('player:command'),
    onState: on('player:state'),
    onLyric: on('player:lyric')
  },
  mini: {
    open: () => call('mini:open'),
    close: () => call('mini:close'),
    command: (cmd, arg) => call('mini:command', cmd, arg),
    ready: () => call('mini:ready'),
    lyric: () => call('mini:lyric'),
    onOpened: on('mini:opened'),
    onClosed: on('mini:closed')
  },
  store: {
    get: () => call('store:get'),
    setSetting: (k, v) => call('store:setSetting', k, v),
    toggleLike: (song) => call('store:toggleLike', song),
    addRecent: (song) => call('store:addRecent', song),
    clearSearches: () => call('store:clearSearches'),
    createPlaylist: (name) => call('store:createPlaylist', name),
    addToPlaylist: (id, song) => call('store:addToPlaylist', id, song),
    removeFromPlaylist: (id, videoId) => call('store:removeFromPlaylist', id, videoId),
    renamePlaylist: (id, name) => call('store:renamePlaylist', id, name),
    deletePlaylist: (id) => call('store:deletePlaylist', id),
    saveQueue: (q) => call('store:saveQueue', q)
  },
  dl: {
    start: (song) => call('dl:start', song),
    cancel: (id) => call('dl:cancel', id),
    remove: (id) => call('dl:remove', id),
    list: () => call('dl:list'),
    openFolder: () => call('dl:openFolder'),
    chooseFolder: () => call('dl:chooseFolder'),
    onUpdate: on('dl:update')
  },
  onToast: on('toast')
});
