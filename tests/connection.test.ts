import { beforeEach, describe, expect, it } from 'vitest'
import type { MidiMessage } from '../src/core/types'
import { MidiConnection, type ConnectionState } from '../src/midi/connection'

class FakePort {
  state = 'connected'
  onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null = null
  busy = false
  opened: Promise<void> = Promise.resolve()
  constructor(readonly id: string, readonly name: string) {}
  async open() {
    await this.opened
    if (this.busy) throw new Error('InvalidAccessError')
  }
  async close() {}
  hit(note: number, time = 1) {
    this.onmidimessage?.({ data: new Uint8Array([0x99, note, 100]), timeStamp: time })
  }
}

class FakeAccess {
  inputs = new Map<string, FakePort>()
  onstatechange: (() => void) | null = null
  async plug(port: FakePort) {
    port.state = 'connected'
    this.inputs.set(port.id, port)
    await this.notify()
  }
  async unplug(port: FakePort) {
    port.state = 'disconnected'
    this.inputs.delete(port.id)
    await this.notify()
  }
  private async notify() {
    this.onstatechange?.()
    await new Promise((r) => setTimeout(r))
  }
}

let access: FakeAccess
let state: ConnectionState
let received: MidiMessage[]

function createConnection(
  preferredName: string | null = null,
  requestAccess = async () => access as unknown as MIDIAccess,
) {
  return new MidiConnection({
    requestAccess,
    onStateChange: (next) => (state = next),
    onMessage: (m) => received.push(m),
    preferredName,
  })
}

beforeEach(() => {
  access = new FakeAccess()
  received = []
})

describe('MidiConnection', () => {
  it('connects by itself when the kit shows up later', async () => {
    await createConnection().start()
    expect(state).toEqual({ type: 'no-device' })
    const port = new FakePort('1', 'TDX-15S')
    await access.plug(port)
    expect(state).toEqual({ type: 'connected', name: 'TDX-15S' })
    port.hit(38, 12.5)
    expect(received).toEqual([{ timeMs: 12.5, bytes: [0x99, 38, 100] }])
  })

  it('reconnects by name, even with another id', async () => {
    const oldPort = new FakePort('1', 'TDX-15S')
    access.inputs.set('1', oldPort)
    await createConnection().start()
    await access.unplug(oldPort)
    expect(state).toEqual({ type: 'disconnected', name: 'TDX-15S' })
    const newPort = new FakePort('9', 'TDX-15S')
    await access.plug(newPort)
    expect(state).toEqual({ type: 'connected', name: 'TDX-15S' })
    oldPort.hit(1)
    newPort.hit(36)
    expect(received.map((m) => m.bytes[1])).toEqual([36])
  })

  it('does not switch to another device when the kit drops', async () => {
    const kit = new FakePort('1', 'TDX-15S')
    access.inputs.set('1', kit).set('2', new FakePort('2', 'Keyboard'))
    await createConnection().start()
    await access.unplug(kit)
    expect(state).toEqual({ type: 'disconnected', name: 'TDX-15S' })
  })

  it('prefers the device used last time', async () => {
    access.inputs.set('1', new FakePort('1', 'Keyboard')).set('2', new FakePort('2', 'TDX-15S'))
    await createConnection('TDX-15S').start()
    expect(state).toEqual({ type: 'connected', name: 'TDX-15S' })
  })

  it('reports a busy port and opens it on retry', async () => {
    const port = new FakePort('1', 'TDX-15S')
    port.busy = true
    access.inputs.set('1', port)
    const connection = createConnection()
    await connection.start()
    expect(state).toMatchObject({ type: 'port-busy', name: 'TDX-15S' })
    port.busy = false
    await connection.retry()
    expect(state).toEqual({ type: 'connected', name: 'TDX-15S' })
  })

  it('switches devices and stops listening to the previous one', async () => {
    const keyboard = new FakePort('1', 'Keyboard')
    const kit = new FakePort('2', 'TDX-15S')
    access.inputs.set('1', keyboard).set('2', kit)
    const connection = createConnection()
    await connection.start()
    await connection.select('2')
    keyboard.hit(1)
    kit.hit(38)
    expect(received.map((m) => m.bytes[1])).toEqual([38])
  })

  it('ignores an open that finishes after the cable is gone', async () => {
    const port = new FakePort('1', 'TDX-15S')
    let release = () => {}
    port.opened = new Promise((r) => (release = r))
    access.inputs.set('1', port)
    const starting = createConnection().start()
    await new Promise((r) => setTimeout(r))
    await access.unplug(port)
    release()
    await starting
    expect(state).toEqual({ type: 'no-device' })
    expect(port.onmidimessage).toBeNull()
  })

  it('reports denied access', async () => {
    await createConnection(null, async () => Promise.reject(new Error('denied'))).start()
    expect(state).toMatchObject({ type: 'no-access' })
  })
})
