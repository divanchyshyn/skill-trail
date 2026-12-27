import { afterEach, describe, expect, it, vi } from 'vitest'

import { forgetStored, onStoredChange, readStored, writeStored } from './device'

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe('device storage', () => {
  it('keeps a value until it is forgotten', () => {
    expect(readStored('thing')).toBeNull()
    writeStored('thing', { pages: 2 })
    expect(readStored('thing')).toEqual({ pages: 2 })
    forgetStored('thing')
    expect(readStored('thing')).toBeNull()
  })

  it('treats damaged text as nothing stored', () => {
    window.localStorage.setItem('skill-trail.thing', '{half')
    expect(readStored('thing')).toBeNull()
  })

  it('tells what another window has changed, until nobody listens', () => {
    const heard: unknown[] = []
    const stop = onStoredChange('thing', (value) => heard.push(value))
    const otherWindow = (key: string, text: string) => {
      window.localStorage.setItem(key, text)
      window.dispatchEvent(new StorageEvent('storage', { key }))
    }
    otherWindow('skill-trail.other', '1')
    otherWindow('skill-trail.thing', '2')
    stop()
    otherWindow('skill-trail.thing', '3')
    expect(heard).toEqual([2])
  })

  it('falls back to memory when the browser refuses storage', () => {
    const refuse = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse)

    writeStored('thing', 7)
    expect(readStored('thing')).toBe(7)
    forgetStored('thing')
    expect(readStored('thing')).toBeNull()
  })
})
