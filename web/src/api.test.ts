import { afterEach, expect, it, vi } from 'vitest'

import { api, onSessionEnded } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('does not end a new session because of a late answer to the one before', async () => {
  const answers: ((response: Response) => void)[] = []
  vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => answers.push(resolve)))
  const ended = vi.fn()
  const refuse = (index: number) => answers[index](new Response(null, { status: 401 }))

  const signOut = onSessionEnded(ended)
  const late = api.books()
  signOut()
  const signOutAgain = onSessionEnded(ended)
  const current = api.books()

  refuse(0)
  await expect(late).rejects.toMatchObject({ status: 401 })
  expect(ended).not.toHaveBeenCalled()
  refuse(1)
  await expect(current).rejects.toMatchObject({ status: 401 })
  expect(ended).toHaveBeenCalledOnce()
  signOutAgain()
})
