import { expect, it } from 'vitest'

import { parseReading } from './readingInput'

const typed = { date: '2026-12-20', pages: '1', minutes: '3', seconds: '20' }
const parse = (change: Partial<typeof typed>) => parseReading({ ...typed, ...change }, '2026-12-21')

it('reads minutes and seconds as one time', () => {
  expect(parse({})).toEqual({ activityDate: '2026-12-20', pages: 1, activeSeconds: 200 })
})

it.each([
  [{ date: '' }, 'dateRequired'],
  [{ date: '2026-12-22' }, 'dateFuture'],
  [{ pages: '0' }, 'pagesInvalid'],
  [{ pages: '1.5' }, 'pagesInvalid'],
  [{ pages: '9999999999' }, 'pagesInvalid'],
  [{ minutes: '-1' }, 'minutesInvalid'],
  [{ minutes: '' }, 'minutesInvalid'],
  [{ seconds: '60' }, 'secondsInvalid'],
  [{ minutes: '0', seconds: '0' }, 'timeInvalid'],
  [{ minutes: '99999999' }, 'timeInvalid'],
] as const)('explains what is wrong with %o', (change, error) => {
  expect(parse(change)).toBe(error)
})
