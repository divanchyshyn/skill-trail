import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { FINDS } from './finds'
import { photoOf } from './photos'
import { SOURCES } from './sources'

const PHOTOS = join(process.cwd(), 'src/discoveries/photos')
const photo = (id: string) => readFileSync(join(PHOTOS, `${id}.webp`))
const ids = FINDS.map((find) => find.id)

describe('the catalogue', () => {
  it('goes from the surface down, with every find once', () => {
    const depths = FINDS.map((find) => find.depth)
    expect(depths).toEqual([...depths].sort((a, b) => a - b))
    expect(new Set(ids).size).toBe(ids.length)
    expect(depths.every((depth) => Number.isInteger(depth) && depth > 0)).toBe(true)
  })

  it('never leaves the way down to 1,000 m empty for long', () => {
    const depths = [0, ...FINDS.map((find) => find.depth).filter((depth) => depth <= 1000)]
    const gaps = depths.slice(1).map((depth, index) => depth - depths[index])
    expect(Math.max(...gaps)).toBeLessThanOrEqual(70)
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeLessThanOrEqual(40)
  })

  it.each(FINDS)('$id says a few short sentences in both languages', ({ name, fact }) => {
    const count = (text: string) => text.split(/\s+/).length
    for (const language of ['nb', 'en'] as const) {
      expect(name[language].trim()).not.toBe('')
      expect(fact[language]).toMatch(/[.”»]$/)
      const sentences = fact[language].split(/(?<=\.[”»]?)\s+/)
      expect([3, 4]).toContain(sentences.length)
      expect(count(sentences[0])).toBeLessThanOrEqual(12)
      expect(Math.max(...sentences.map(count))).toBeLessThanOrEqual(14)
      // More than this pushes the picture off a small phone.
      expect(count(fact[language])).toBeLessThanOrEqual(42)
    }
  })

  it('records where every depth and photo comes from', () => {
    expect(Object.keys(SOURCES).sort()).toEqual([...ids].sort())
    for (const { depth, fact = [], photo: { page, author } } of Object.values(SOURCES)) {
      expect(depth.length).toBeGreaterThan(0)
      expect([...depth, ...fact, page].every((url) => url.startsWith('https://'))).toBe(true)
      expect(author).not.toBe('')
    }
  })

  it.each(FINDS)('$id names the licence under the picture when it must', ({ id, photo }) => {
    const { licence } = SOURCES[id].photo
    expect(photo.credit).not.toBe('')
    expect(photo.licence).toBe(licence === 'Public domain' ? undefined : licence)
    expect(licence).toMatch(/^(Public domain|CC BY(-SA)? \d\.\d)$/)
  })
})

describe('the photos', () => {
  it('has exactly one for every find', () => {
    expect(readdirSync(PHOTOS).sort()).toEqual(ids.map((id) => `${id}.webp`).sort())
    expect(ids.every((id) => photoOf(id).includes(id))).toBe(true)
  })

  it('stays small enough for a phone', () => {
    const sizes = ids.map((id) => photo(id).length)
    expect(Math.max(...sizes)).toBeLessThan(100_000)
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(8_000_000)
  })

  it.each(ids)('%s carries no hidden information', (id) => {
    const file = photo(id)
    expect(file.toString('latin1', 0, 4)).toBe('RIFF')
    expect(file.toString('latin1', 8, 12)).toBe('WEBP')
    const chunks: string[] = []
    for (let at = 12; at < file.length; ) {
      chunks.push(file.toString('latin1', at, at + 4))
      const size = file.readUInt32LE(at + 4)
      at += 8 + size + (size % 2)
    }
    expect(chunks.filter((name) => ['EXIF', 'XMP ', 'ICCP'].includes(name))).toEqual([])
  })
})
