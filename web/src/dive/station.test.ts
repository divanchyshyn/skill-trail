import { expect, it } from 'vitest'

import { pane } from './station'

it('keeps the room level behind a window that leans with the hull', () => {
  const at = [1.5, 0.3, 1.4] as const
  const glass = pane({ at: [...at], towards: [0, 0.2, 1], radius: 0.34 })
  const place = glass.getAttribute('position')
  const room = glass.getAttribute('room')
  for (let i = 0; i < place.count; i += 1) {
    expect(room.getX(i), 'to the right').toBeCloseTo(place.getX(i) - at[0])
    expect(room.getY(i), 'up').toBeCloseTo(place.getY(i) - at[1])
    expect(room.getZ(i), 'inward').toBeCloseTo(at[2] - place.getZ(i))
  }
})
