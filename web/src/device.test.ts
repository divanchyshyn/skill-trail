import { afterEach, describe, expect, it, vi } from 'vitest'

import { forgetStored, readStored, writeStored } from './device'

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
