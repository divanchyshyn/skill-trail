import { render, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { DiveScene } from './DiveScene'

const slow = vi.hoisted(() => ({ giveUp: () => undefined as void }))

vi.mock('../dive', async () => {
  await new Promise<void>((resolve) => {
    slow.giveUp = resolve
  })
  throw new Error('no 3D here')
})

beforeEach(() => localStorage.clear())

it('arrives after a page that was read before the 3D code gave up, also on a new device', async () => {
  const onArrive = vi.fn()
  const scene = (depth: number) => (
    <DiveScene
      depth={depth}
      visit={null}
      station={null}
      active
      look={{ parts: [], name: null }}
      focus={null}
      onDepth={() => undefined}
      onArrive={onArrive}
      passer={null}
      onPass={() => undefined}
      company={{ shoal: null, jellies: [] }}
      onCompany={() => undefined}
    />
  )
  const { rerender } = render(scene(300))
  rerender(scene(310))
  await waitFor(() => {
    slow.giveUp()
    expect(onArrive).toHaveBeenCalledWith(310)
  })
  expect(onArrive).toHaveBeenCalledOnce()
})
