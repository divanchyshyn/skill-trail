import { bluefinTuna, cod, greenlandShark, grenadier, pelicanEel, saithe, salmon, spinyDogfish, sunfish } from './fishes'
import type { Creature } from './model'
import { dumboOctopus, giantSquid, leatherbackTurtle } from './others'
import { bottlenoseWhale, harbourPorpoise, humpback, orca, spermWhale } from './whales'

export { buildCreature } from './model'
export type { Creature } from './model'

/** Named after the animals in `discoveries/passers.ts`. */
export const CREATURES = {
  nise: harbourPorpoise,
  torsk: cod,
  havlaerskilpadde: leatherbackTurtle,
  spekkhogger: orca,
  sei: saithe,
  haakjerring: greenlandShark,
  makrellstorje: bluefinTuna,
  kjempeblekksprut: giantSquid,
  knolhval: humpback,
  pigghaa: spinyDogfish,
  pelikanaal: pelicanEel,
  dumboblekksprut: dumboOctopus,
  maanefisk: sunfish,
  spermhval: spermWhale,
  laks: salmon,
  skolest: grenadier,
  nebbhval: bottlenoseWhale,
} satisfies Record<string, Creature>

export type CreatureId = keyof typeof CREATURES
