// Limited, explicit API for the renderer (contextIsolation + sandbox).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pulse', {
  auth: {
    status: () => ipcRenderer.invoke('auth:status'),
    signIn: () => ipcRenderer.invoke('auth:signIn'),
    signOut: () => ipcRenderer.invoke('auth:signOut')
  },
  api: (action, payload) => ipcRenderer.invoke('api:call', action, payload),
  calendar: (fromIso, toIso) => ipcRenderer.invoke('calendar:events', fromIso, toIso),
  sendReport: (msg) => ipcRenderer.invoke('gmail:sendReport', msg),
  driveUpload: (f) => ipcRenderer.invoke('drive:upload', f),
  driveCheck: (q) => ipcRenderer.invoke('drive:check', q),
  driveGrant: (q) => ipcRenderer.invoke('drive:grant', q),
  driveRead: (q) => ipcRenderer.invoke('drive:read', q),
  gmailList: (q) => ipcRenderer.invoke('gmail:list', q),
  gmailThread: (q) => ipcRenderer.invoke('gmail:thread', q),
  gmailSignature: () => ipcRenderer.invoke('gmail:signature'),
  contacts: (q) => ipcRenderer.invoke('contacts:search', q),
  chatSend: (q) => ipcRenderer.invoke('chat:send', q),
  chatSpaces: () => ipcRenderer.invoke('chat:spaces'),
  chatList: (q) => ipcRenderer.invoke('chat:list', q),
  reportPdf: (opts) => ipcRenderer.invoke('report:pdf', opts),
  cache: {
    get: () => ipcRenderer.invoke('cache:get'),
    set: (data) => ipcRenderer.invoke('cache:set', data)
  },
  splashStatus: (text) => ipcRenderer.invoke('splash:status', text),
  version: () => ipcRenderer.invoke('app:version'),
  micAccess: () => ipcRenderer.invoke('voice:mic'),
  onVoiceToggle: (cb) => ipcRenderer.on('voice:toggle', () => cb()),
  onUpdateReady: (cb) => ipcRenderer.on('update:ready', (_e, v) => cb(v)),
  onUpdateAvailable: (cb) => ipcRenderer.on('update:available', (_e, v) => cb(v)),
  onManualUpdate: (cb) => ipcRenderer.on('update:manual', (_e, v) => cb(v)),
  downloadUpdate: (url) => ipcRenderer.invoke('update:download', url),
  installUpdate: () => ipcRenderer.invoke('update:install')
});
