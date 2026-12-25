import { describe, expect, it } from 'vitest'

import { weekOf } from './week'

describe('the week', () => {
  it('runs from Monday to Sunday, whatever day it is', () => {
    const dates = (today: string) => weekOf(today, [], 'nb').map((day) => day.date)
    const week = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']
    expect(dates('2026-12-21')).toEqual(week)
    expect(dates('2026-12-27')).toEqual(week)
    expect(dates('2027-01-01')[0]).toBe('2026-12-28')
  })

  it('marks days with reading and today, in the chosen language', () => {
    const week = weekOf('2026-12-23', ['2026-12-20', '2026-12-22', '2026-12-22'], 'nb')
    expect(week.map((day) => day.read)).toEqual([false, true, false, false, false, false, false])
    expect(week.findIndex((day) => day.today)).toBe(2)
    expect(week.map((day) => day.letter).join('')).toBe('MTOTFLS')
    expect(weekOf('2026-12-23', [], 'en')[0].name).toBe('Monday')
  })
})
