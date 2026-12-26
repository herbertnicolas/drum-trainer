import { describe, expect, it } from 'vitest'
import { recordingFileName, resolveDataDir } from '../electron/paths'

describe('resolveDataDir', () => {
  it('uses D:\\ on Windows', () => {
    expect(resolveDataDir('C:\\default', {}, 'win32', () => true)).toBe('D:\\apps\\drum-trainer\\data')
  })
  it('falls back to the default without D:\\ or on another system', () => {
    expect(resolveDataDir('C:\\default', {}, 'win32', () => false)).toBe('C:\\default')
    expect(resolveDataDir('/default', {}, 'linux', () => true)).toBe('/default')
  })
  it('honors DRUM_TRAINER_DATA', () => {
    expect(resolveDataDir('/default', { DRUM_TRAINER_DATA: 'E:\\x' }, 'win32', () => true)).toBe('E:\\x')
  })
})

it('builds a file name that is valid on Windows', () => {
  expect(recordingFileName(new Date(2026, 0, 2, 3, 4, 5))).toBe('recording_2026-01-02_03-04-05.json')
})
