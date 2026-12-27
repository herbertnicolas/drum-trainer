import { contextBridge, ipcRenderer } from 'electron'
import type { HistoryResult, PracticeSession, SaveResult } from '../src/core/session'
import type { Recording } from '../src/midi/recording'

const api = {
  saveRecording: (recording: Recording): Promise<string> =>
    ipcRenderer.invoke('recording:save', recording),
  openRecordingsFolder: (): Promise<void> => ipcRenderer.invoke('recording:open-folder'),
  saveSession: (session: PracticeSession): Promise<SaveResult> =>
    ipcRenderer.invoke('session:save', session),
  loadHistory: (songId: string): Promise<HistoryResult> =>
    ipcRenderer.invoke('session:history', songId),
}

export type AppApi = typeof api

contextBridge.exposeInMainWorld('drumTrainer', api)
