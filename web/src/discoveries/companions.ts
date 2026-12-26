import type { Company } from '../dive'
import type { Language } from '../types'
import { ofTheDay } from './passers'

type Shoal = NonNullable<Company['shoal']>
type Jelly = Company['jellies'][number]

/** Someone who stays around the boat, drawn in 3D from these measures. */
export interface Companion<Looks> {
  id: string
  name: Record<Language, string>
  /** Shown only between these depths in metres, which lie inside what `companionSources.ts` records. */
  from: number
  to: number
  looks: Omit<Looks, 'id'>
}

/** Neighbours in the list are unlike each other, because every day takes the next one. */
export const SHOALS: readonly Companion<Shoal>[] = [
  {
    id: 'sild',
    name: { nb: 'Sild', en: 'Atlantic herring' },
    from: 0,
    to: 200,
    looks: { body: 'fish', length: 0.3, tall: 0.2, count: 130, speed: 0.75, apart: 1.15, back: '#2c5564', side: '#8d9da2', silver: 1 },
  },
  {
    id: 'storkrill',
    name: { nb: 'Storkrill', en: 'Northern krill' },
    from: 100,
    to: 600,
    // Drawn as large as the biggest are; smaller ones could not be told apart from the snow.
    looks: { body: 'krill', length: 0.06, tall: 0.24, count: 130, speed: 0.2, apart: 0.5, back: '#b8442e', side: '#e2a48e', silver: 0.15, marks: 'lights', tiny: true },
  },
  {
    id: 'makrell',
    name: { nb: 'Makrell', en: 'Atlantic mackerel' },
    from: 0,
    to: 200,
    looks: { body: 'fish', length: 0.34, tall: 0.18, count: 90, speed: 1, apart: 1.2, back: '#2a857c', side: '#98a5a4', silver: 0.9, marks: 'bars' },
  },
  {
    id: 'kolmule',
    name: { nb: 'Kolmule', en: 'Blue whiting' },
    from: 150,
    to: 900,
    looks: { body: 'fish', length: 0.32, tall: 0.15, count: 80, speed: 0.5, apart: 1.3, back: '#4b5f70', side: '#8f9ba3', silver: 0.7 },
  },
  {
    id: 'nordlig-lysprikkfisk',
    name: { nb: 'Nordlig lysprikkfisk', en: 'Glacier lanternfish' },
    from: 200,
    to: 1400,
    looks: { body: 'fish', length: 0.1, tall: 0.24, count: 120, speed: 0.26, apart: 0.6, back: '#5a5552', side: '#9aa3a8', silver: 0.8, marks: 'lights', tiny: true },
  },
  {
    id: 'cyclothone',
    name: { nb: 'Cyclothone', en: 'Veiled anglemouth' },
    from: 900,
    to: 5300,
    looks: { body: 'fish', length: 0.076, tall: 0.15, count: 100, speed: 0.14, apart: 0.6, back: '#4a3a32', side: '#77624f', silver: 0.3, marks: 'lights', tiny: true },
  },
  {
    id: 'eurythenes',
    name: { nb: 'Tangloppe', en: 'Deep-sea amphipod' },
    from: 4000,
    to: 7800,
    looks: { body: 'krill', length: 0.075, tall: 0.42, count: 70, speed: 0.22, apart: 0.7, back: '#b5533a', side: '#dc9a7c', silver: 0.1, tiny: true },
  },
  {
    id: 'marianer-ringbuk',
    name: { nb: 'Ringbuk', en: 'Mariana snailfish' },
    from: 6200,
    to: 8170,
    looks: { body: 'snailfish', length: 0.22, tall: 0.26, count: 7, speed: 0.14, apart: 0.7, back: '#e6c3bd', side: '#f0d9d4', silver: 0.05, tiny: true },
  },
  {
    id: 'tangloppe',
    name: { nb: 'Tangloppe', en: 'Trench amphipod' },
    from: 8000,
    to: 10_890,
    looks: { body: 'krill', length: 0.045, tall: 0.42, count: 130, speed: 0.2, apart: 0.5, back: '#d8c3a4', side: '#efe3cf', silver: 0.1, tiny: true },
  },
]

export const JELLIES: readonly Companion<Jelly>[] = [
  {
    id: 'brennmanet',
    name: { nb: 'Brennmanet', en: 'Lion’s mane jellyfish' },
    from: 0,
    to: 20,
    looks: { form: 'mane', across: 0.7, count: 3 },
  },
  {
    id: 'glassmanet',
    name: { nb: 'Glassmanet', en: 'Moon jellyfish' },
    from: 0,
    to: 200,
    looks: { form: 'moon', across: 0.34, count: 6 },
  },
  {
    id: 'lobekammanet',
    name: { nb: 'Lobekammanet', en: 'Northern comb jelly' },
    from: 0,
    to: 1000,
    looks: { form: 'comb', across: 0.11, count: 6 },
  },
  {
    id: 'kronemanet',
    name: { nb: 'Kronemanet', en: 'Helmet jellyfish' },
    from: 100,
    to: 2700,
    looks: { form: 'crown', across: 0.26, count: 5 },
  },
  {
    id: 'atolla',
    name: { nb: 'Atolla', en: 'Atolla jellyfish' },
    from: 1000,
    to: 4000,
    looks: { form: 'atolla', across: 0.17, count: 5 },
  },
]

const dressed = <Looks,>({ id, looks }: Companion<Looks>) => ({ id, ...looks })

/** Who keeps the boat company at this depth on this day. */
export function companyOn(date: string, depth: number): Company {
  const [shoal] = ofTheDay(SHOALS, date, depth)
  return {
    shoal: shoal ? dressed(shoal) : null,
    jellies: ofTheDay(JELLIES, date, depth).slice(0, 2).map(dressed),
  }
}
