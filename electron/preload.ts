import { contextBridge, ipcRenderer } from 'electron'
import type { Recording } from '../src/midi/recording'

const api = {
  saveRecording: (recording: Recording): Promise<string> =>
    ipcRenderer.invoke('recording:save', recording),
  openRecordingsFolder: (): Promise<void> => ipcRenderer.invoke('recording:open-folder'),
}

export type AppApi = typeof api

contextBridge.exposeInMainWorld('drumTrainer', api)
