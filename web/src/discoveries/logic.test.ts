import { beforeEach, describe, expect, it } from 'vitest'

import { writeStored } from '../device'
import type { Find } from './finds'
import {
  findsAbove,
  findToShow,
  loadShownFinds,
  nextFind,
  rememberShown,
  SHOWN_FINDS_KEY,
  sonarContact,
} from './logic'

const at = (depth: number): Find => ({
  id: `find-${depth}`,
  depth,
  name: { nb: 'Funn', en: 'Find' },
  fact: { nb: 'Noe sant.', en: 'Something true.' },
  photo: { credit: 'Somebody' },
})
const FIVE = [at(20), at(50), at(90), at(130), at(400)]
const depths = (finds: Find[]) => finds.map((find) => find.depth)

describe('what belongs to a depth', () => {
  it('counts a find from the metre it lies at', () => {
    expect(depths(findsAbove(49, FIVE))).toEqual([20])
    expect(depths(findsAbove(50, FIVE))).toEqual([20, 50])
    expect(findsAbove(0, FIVE)).toEqual([])
  })

  it('takes finds away again when a page is corrected', () => {
    expect(depths(findsAbove(100, FIVE))).toEqual([20, 50, 90])
    expect(depths(findsAbove(80, FIVE))).toEqual([20, 50])
  })

  it('knows the next one, and the end', () => {
    expect(nextFind(50, FIVE)?.depth).toBe(90)
    expect(nextFind(400, FIVE)).toBeNull()
  })
})

describe('the sonar', () => {
  it('sees something at most 30 m below', () => {
    expect(sonarContact(59, FIVE)).toBeNull()
    expect(sonarContact(60, FIVE)).toEqual({ find: FIVE[2], metresBelow: 30 })
    expect(sonarContact(80, FIVE)?.metresBelow).toBe(10)
  })

  it('is empty just after a find and at the end', () => {
    expect(sonarContact(130, FIVE)).toBeNull()
    expect(sonarContact(9000, FIVE)).toBeNull()
  })
})

describe('new finds', () => {
  beforeEach(() => writeStored(SHOWN_FINDS_KEY, []))

  const show = (depth: number) => findToShow(depth, loadShownFinds(), FIVE)?.depth ?? null

  it('come once', () => {
    expect(show(10)).toBeNull()
    expect(show(20)).toBe(20)
    rememberShown('find-20')
    expect(show(20)).toBeNull()
    expect(show(40)).toBeNull()
    expect(show(50)).toBe(50)
  })

  it('come one at a time after many pages, and the others stay in the logbook', () => {
    expect(show(400)).toBe(400)
    rememberShown('find-400')
    expect(show(400)).toBeNull()
    expect(show(500)).toBeNull()
  })

  it('do not come again after a page was taken away and read once more', () => {
    rememberShown('find-20')
    expect(show(10)).toBeNull()
    expect(show(20)).toBeNull()
  })

  it('still come after a wrong page number was corrected', () => {
    rememberShown('find-400')
    expect(show(50)).toBe(50)
  })

  it('survive nonsense in the memory of the device', () => {
    writeStored(SHOWN_FINDS_KEY, { broken: true })
    expect(loadShownFinds().size).toBe(0)
    writeStored(SHOWN_FINDS_KEY, ['find-20', 7, null])
    expect([...loadShownFinds()]).toEqual(['find-20'])
  })
})
