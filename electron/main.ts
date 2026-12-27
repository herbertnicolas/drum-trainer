import { mkdirSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import type { PracticeSession } from '../src/core/session'
import type { Recording } from '../src/midi/recording'
import { readSetting } from './db/config'
import { Database } from './db/database'
import { SessionStore } from './db/session-store'
import { recordingFileName, recordingsDir, resolveDataDir } from './paths'

const dataDir = resolveDataDir(app.getPath('userData'))
mkdirSync(dataDir, { recursive: true })
// Must run before the app is ready: Electron's cache and preferences live here.
app.setPath('userData', dataDir)

// Two processes would fight over the same MIDI port, which is usually exclusive on Windows.
if (!app.requestSingleInstanceLock()) app.quit()

// Electron asks for `midiSysex` even when the page requests access without SysEx.
const ALLOWED_PERMISSIONS = new Set<string>(['midi', 'midiSysex'])

function setUpPermissions(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, respond) => {
    respond(ALLOWED_PERMISSIONS.has(permission))
  })
  // The `media` check only reveals the names of the audio outputs, used to store one
  // calibration for each. Opening a microphone still needs the request above, and is denied.
  session.defaultSession.setPermissionCheckHandler(
    (_contents, permission) => ALLOWED_PERMISSIONS.has(permission) || permission === 'media',
  )
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#12131c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // Lets the drum sounds play on the first hit, before any click in the window.
      autoplayPolicy: 'no-user-gesture-required',
      // Without this, Chromium slows the window down when it loses focus.
      backgroundThrottling: false,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

ipcMain.handle('recording:save', async (_event, recording: Recording): Promise<string> => {
  const dir = recordingsDir(dataDir)
  await mkdir(dir, { recursive: true })
  const path = join(dir, recordingFileName(new Date(recording.startedAt)))
  await writeFile(path, JSON.stringify(recording, null, 1), { encoding: 'utf8', flag: 'wx' })
  return path
})

ipcMain.handle('recording:open-folder', async (): Promise<void> => {
  const dir = recordingsDir(dataDir)
  await mkdir(dir, { recursive: true })
  const error = await shell.openPath(dir)
  if (error) throw new Error(error)
})

const databaseUrl = readSetting('DATABASE_URL', [app.getAppPath(), dataDir])
const sessions = new SessionStore(
  databaseUrl ? new Database(databaseUrl) : null,
  join(dataDir, 'pending-sessions'),
)

ipcMain.handle('session:save', (_event, session: PracticeSession) => sessions.save(session))
ipcMain.handle('session:history', (_event, songId: string) => sessions.loadHistory(songId))

app.on('second-instance', () => {
  const [window] = BrowserWindow.getAllWindows()
  if (window?.isMinimized()) window.restore()
  window?.focus()
})
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(() => {
  setUpPermissions()
  createWindow()
})
