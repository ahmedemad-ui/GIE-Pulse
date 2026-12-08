// Limited, explicit API for the renderer (contextIsolation + sandbox).
const { contextBridge, ipcRenderer: ipc } = require('electron');
// Errors crossing IPC arrive as "Error invoking remote method 'api:call': Error: <real reason>" — keep the reason only,
// so the app can tell a dead sign-in from a network problem.
const clean = (e) => { const m = String((e && e.message) || e || '').replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/, ''); return new Error(m || 'error'); };
const ipcRenderer = { invoke: (...a) => ipc.invoke(...a).catch((e) => { throw clean(e); }), on: (...a) => ipc.on(...a), send: (...a) => ipc.send(...a), removeListener: (...a) => ipc.removeListener(...a), removeAllListeners: (...a) => ipc.removeAllListeners(...a) };

contextBridge.exposeInMainWorld('pulse', {
  auth: {
    status: () => ipcRenderer.invoke('auth:status'),
    signIn: () => ipcRenderer.invoke('auth:signIn'),
    signOut: () => ipcRenderer.invoke('auth:signOut')
  },
  api: (action, payload) => ipcRenderer.invoke('api:call', action, payload),
  calendar: (fromIso, toIso) => ipcRenderer.invoke('calendar:events', fromIso, toIso),
  calendarDetails: (fromIso, toIso) => ipcRenderer.invoke('calendar:details', fromIso, toIso),
  calendarCreate: (opts) => ipcRenderer.invoke('calendar:create', opts),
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
  openMarsad: () => ipcRenderer.invoke('app:openMarsad'),
  ring: {
    muted: () => ipcRenderer.invoke('ring:muted'),
    setMuted: (v) => ipcRenderer.invoke('ring:setMuted', v),
    notify: (n) => ipcRenderer.invoke('ring:notify', n),
    visible: () => ipcRenderer.invoke('app:visible'),
    onMuted: (cb) => ipcRenderer.on('ring:muted', (_e, v) => cb(v)),
    onOpen: (cb) => ipcRenderer.on('ring:open', (_e, ref) => cb(ref))
  },
  micAccess: () => ipcRenderer.invoke('voice:mic'),
  hrm: {
    clock: (kind) => ipcRenderer.invoke('hrm:clock', kind),
    status: () => ipcRenderer.invoke('hrm:status'),
    save: (creds) => ipcRenderer.invoke('hrm:save', creds),
    clear: () => ipcRenderer.invoke('hrm:clear')
  },
  onVoiceToggle: (cb) => ipcRenderer.on('voice:toggle', () => cb()),
  onUpdateReady: (cb) => ipcRenderer.on('update:ready', (_e, v) => cb(v)),
  onUpdateAvailable: (cb) => ipcRenderer.on('update:available', (_e, v) => cb(v)),
  onManualUpdate: (cb) => ipcRenderer.on('update:manual', (_e, v) => cb(v)),
  downloadUpdate: (url) => ipcRenderer.invoke('update:download', url),
  installUpdate: () => ipcRenderer.invoke('update:install')
});
