import { describe, expect, it } from 'vitest'

import { copies } from './i18n'

function keysOf(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, nested]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return typeof nested === 'string' ? [path] : keysOf(nested, path)
  })
}

function stringsOf(value: object): string[] {
  return Object.values(value).flatMap((nested) =>
    typeof nested === 'string' ? [nested] : stringsOf(nested),
  )
}

describe('interface copy', () => {
  it('has the same keys and no empty labels in both languages', () => {
    expect(keysOf(copies.nb)).toEqual(keysOf(copies.en))
    for (const language of ['nb', 'en'] as const) {
      for (const text of stringsOf(copies[language])) {
        expect(text.trim()).not.toBe('')
      }
    }
  })

  it('provides different child and gate wording in Bokmål and English', () => {
    expect(copies.nb.gate.title).not.toBe(copies.en.gate.title)
    expect(copies.nb.child.title).not.toBe(copies.en.child.title)
    expect(copies.nb.progress.trendNote).not.toBe(copies.en.progress.trendNote)
    expect(copies.nb.progress.readingsTitle).not.toBe(copies.en.progress.readingsTitle)
  })
})
