import { vi } from 'vitest'

import { FakeServer } from '../demo/fakeServer'

/** Puts a new made-up server in the place of the network. */
export function stubServer(): FakeServer {
  const server = new FakeServer()
  vi.stubGlobal('fetch', vi.fn(server.answer))
  return server
}
