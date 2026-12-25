import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountDive } from './index'

function newHost() {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  const host = document.createElement('div')
  document.body.append(host)
  return host
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('without WebGL', () => {
  it('reports the failure once and leaves nothing behind', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const host = newHost()
    const onFailure = vi.fn()
    const mounted = mountDive(host, 370, { onFailure })
    mounted.sailTo(380)
    await vi.waitFor(() => expect(onFailure).toHaveBeenCalledOnce())
    expect(host.childElementCount).toBe(0)
    expect(mounted.snapshot(100)).toBeNull()
    mounted.dispose()
    expect(onFailure).toHaveBeenCalledOnce()
  })

  it('says nothing when it was taken away before it could start', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const host = newHost()
    const onFailure = vi.fn()
    mountDive(host, 0, { onFailure }).dispose()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(host.childElementCount).toBe(0)
    expect(onFailure).not.toHaveBeenCalled()
  })
})
