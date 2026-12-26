import { describe, expect, it } from 'vitest'
import { cameraGain, daylight, lampsNeeded, smoothstep, waterAt } from './water'

const luminance = (depth: number) => {
  const [r, g, b] = waterAt(depth).ambient
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('daylight under water', () => {
  it('takes red first and blue last', () => {
    for (const depth of [5, 15, 50, 90]) {
      const [red, green, blue] = daylight(depth)
      expect(red).toBeLessThan(green)
      expect(green).toBeLessThan(blue)
    }
    expect(daylight(0)).toEqual([1, 1, 1])
    expect(daylight(-3)).toEqual([1, 1, 1])
  })

  it('only gets darker on the way down, also after the camera opens up', () => {
    for (let depth = 15; depth < 11_000; depth += 5) {
      expect(luminance(depth + 5)).toBeLessThan(luminance(depth))
    }
  })

  it('is blue-green at 15 m, dim blue at 90 m, and still blue where it would be black in truth', () => {
    const shallow = waterAt(15).ambient
    const twilight = waterAt(90).ambient
    expect(shallow[1] / shallow[2]).toBeGreaterThan(0.6)
    expect(twilight[1] / twilight[2]).toBeLessThan(0.5)
    expect(luminance(90)).toBeLessThan(luminance(15) / 2)
    for (const depth of [300, 1000, 4000, 10_900]) {
      const [red, green, blue] = waterAt(depth).ambient
      expect(blue).toBeGreaterThan(0.09)
      expect(red).toBeLessThan(green / 5)
      expect(green).toBeLessThan(blue / 2)
    }
  })

  it('changes smoothly, without a visible step between neighbouring depths', () => {
    for (let depth = 0; depth < 600; depth += 1) {
      const here = waterAt(depth)
      const next = waterAt(depth + 1)
      for (const channel of [0, 1, 2]) {
        expect(Math.abs(next.ambient[channel] - here.ambient[channel])).toBeLessThan(0.06)
        expect(Math.abs(next.extinction[channel] - here.extinction[channel])).toBeLessThan(0.001)
      }
      expect(Math.abs(next.sun - here.sun)).toBeLessThan(0.05)
      expect(Math.abs(next.lampGain - here.lampGain)).toBeLessThan(0.02)
    }
  })

  it('has no sun or light shafts left in the deep, and full lamp gain', () => {
    const deep = waterAt(600)
    expect(deep.sun).toBeLessThan(1e-6)
    expect(deep.shafts).toBe(0)
    expect(deep.lampGain).toBe(1)
    expect(waterAt(15).shafts).toBeGreaterThan(0.4)
  })

  it('limits how far the camera opens up', () => {
    expect(cameraGain(0)).toBe(1)
    expect(cameraGain(5000)).toBe(cameraGain(600))
  })
})

describe('lamps', () => {
  it('come on where the daylight ends', () => {
    expect(lampsNeeded(15)).toBe(false)
    expect(lampsNeeded(90)).toBe(true)
    expect(lampsNeeded(600)).toBe(true)
  })
})

describe('smoothstep', () => {
  it('holds outside its range and is halfway in the middle', () => {
    expect(smoothstep(10, 20, 5)).toBe(0)
    expect(smoothstep(10, 20, 15)).toBe(0.5)
    expect(smoothstep(10, 20, 25)).toBe(1)
  })
})
