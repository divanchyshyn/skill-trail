import { describe, expect, it } from 'vitest'
import { distanceFor, highestAngle, shotAt } from './cameraRig'

describe('camera position', () => {
  it('looks up towards the light near the surface and down on the seabed in the deep', () => {
    expect(shotAt(15).elevation).toBeLessThan(-5)
    expect(shotAt(600).elevation).toBeGreaterThan(5)
  })

  it('moves without jumps during the dive', () => {
    for (let depth = 0; depth < 600; depth += 1) {
      const here = shotAt(depth)
      const next = shotAt(depth + 1)
      expect(Math.abs(next.azimuth - here.azimuth)).toBeLessThan(0.5)
      expect(Math.abs(next.elevation - here.elevation)).toBeLessThan(0.5)
    }
  })

  it('backs away on a narrow screen so the boat fits', () => {
    expect(distanceFor(2.4, 0.45)).toBeGreaterThan(distanceFor(2.4, 0.6))
    expect(distanceFor(2.4, 0.45)).toBeLessThanOrEqual(12)
    expect(distanceFor(2.4, 2.2)).toBe(distanceFor(2.4, 1.8))
  })

  it('never lifts the camera out of the water', () => {
    for (const depth of [5, 6, 8, 12]) {
      const height = Math.sin((highestAngle(depth, 9) * Math.PI) / 180) * 9
      expect(height).toBeLessThan(depth - 1)
    }
    expect(highestAngle(300, 9)).toBe(48)
  })
})
