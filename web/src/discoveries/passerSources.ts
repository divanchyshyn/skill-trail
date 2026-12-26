/** Where the depths and the shape of each passing animal come from. Read by people and tests, not by the app. */
export interface PasserSource {
  /** The deepest and shallowest metres the source gives. */
  known: readonly [from: number, to: number]
  depth: string
  /** A drawing from the side that the 3D body follows in its proportions, and who made it. */
  outline?: string
  author?: string
  licence?: 'CC0 1.0' | 'Public domain'
  note?: string
}

const fishbase = (name: string) => `https://www.fishbase.se/summary/${name}.html`
const wikipedia = (name: string) => `https://en.wikipedia.org/wiki/${name}`
const phylopic = (id: string) => `https://www.phylopic.org/images/${id}`

export const PASSER_SOURCES: Record<string, PasserSource> = {
  nise: {
    known: [0, 220],
    depth: wikipedia('Harbour_porpoise'),
    outline: phylopic('7b6a2a22-303f-4536-b5b8-52389232969a'),
    author: 'Matthew Schmitz',
    licence: 'CC0 1.0',
  },
  torsk: {
    known: [0, 600],
    depth: fishbase('Gadus-morhua'),
    outline: phylopic('483fe84e-23fb-4098-8cbf-9ba2d7e6b779'),
    author: 'Alexandra Hahn',
    licence: 'CC0 1.0',
  },
  havlaerskilpadde: {
    known: [0, 1280],
    depth: wikipedia('Leatherback_sea_turtle'),
    outline: phylopic('1c65c811-4caa-4be3-9936-7a16e6905131'),
    author: 'James R. Spotila and Ray Chatterji',
    licence: 'CC0 1.0',
  },
  spekkhogger: {
    known: [0, 1087],
    depth: wikipedia('Orca'),
    outline: phylopic('c8cbec13-a69c-40d8-836b-902a6b1defcf'),
    author: 'Not named',
    licence: 'CC0 1.0',
  },
  sei: {
    known: [37, 364],
    depth: fishbase('Pollachius-virens'),
    outline: phylopic('b5f46e3c-63cb-40ad-b1ef-03a368142fa5'),
    author: 'Nathan Hermann',
    licence: 'CC0 1.0',
  },
  haakjerring: {
    known: [0, 2992],
    depth: fishbase('Somniosus-microcephalus'),
    outline: phylopic('50f67ea6-a922-4ede-a054-af9632cff470'),
    author: 'Margot Michaud',
    licence: 'CC0 1.0',
  },
  makrellstorje: {
    known: [0, 985],
    depth: fishbase('Thunnus-thynnus'),
    outline: phylopic('16989401-0080-4502-828d-e85a45a262be'),
    author: 'Stuart Humphries',
    licence: 'CC0 1.0',
  },
  kjempeblekksprut: {
    known: [300, 1000],
    depth: wikipedia('Giant_squid'),
    outline: phylopic('32cafb8f-26f9-462d-868b-8a8fe88a662d'),
    author: 'Jamie Whitehouse',
    licence: 'CC0 1.0',
  },
  knolhval: {
    known: [0, 616],
    depth: wikipedia('Humpback_whale'),
    outline: phylopic('fd8d3e5e-24a0-4aa2-9211-987ff86007dd'),
    author: 'Not named',
    licence: 'Public domain',
  },
  pigghaa: {
    known: [0, 1978],
    depth: fishbase('Squalus-acanthias'),
    outline: phylopic('c786f963-7e91-4ecc-8351-400a0ecfdfcc'),
    author: 'Nathan Hermann',
    licence: 'CC0 1.0',
  },
  pelikanaal: {
    known: [500, 7625],
    depth: fishbase('Eurypharynx-pelecanoides'),
    outline: phylopic('205ba057-8727-439c-a3ae-4b82b007f8be'),
    author: 'Not named',
    licence: 'CC0 1.0',
    note: 'No Norwegian name was found. This is the Danish one, which means the same as the English.',
  },
  dumboblekksprut: {
    known: [1000, 7000],
    depth: wikipedia('Grimpoteuthis'),
    note: 'The whole genus. Most are 20 to 30 cm, some much larger (https://www.boem.gov/node/36401). It follows no drawing. The name is not in Norwegian dictionaries; it is the Danish one (https://lex.dk/dybhavets_biologi) in Norwegian spelling.',
  },
  maanefisk: {
    known: [30, 1515],
    depth: fishbase('Mola-mola'),
    outline: phylopic('3e072993-d4fd-440a-8929-07bb19391542'),
    author: 'Not named',
    licence: 'CC0 1.0',
  },
  spermhval: {
    known: [0, 2250],
    depth: wikipedia('Sperm_whale'),
    outline: phylopic('2756dc6c-79a4-4507-a486-3cc613671a54'),
    author: 'Not named',
    licence: 'Public domain',
  },
  laks: {
    known: [0, 210],
    depth: fishbase('Salmo-salar'),
    outline: phylopic('f6c6590d-8aa1-4d08-a25f-e6c90727c071'),
    author: 'Not named',
    licence: 'CC0 1.0',
  },
  skolest: {
    known: [282, 5180],
    depth: fishbase('Coryphaenoides-armatus'),
    outline: phylopic('2dc03e34-234e-4b64-b6cb-e7e2d2a513b2'),
    author: 'Sarah Alewijnse',
    licence: 'CC0 1.0',
    note: 'The abyssal grenadier. Its nearest relative in Norway is the one usually called skolest.',
  },
  nebbhval: {
    known: [0, 2339],
    depth: wikipedia('Northern_bottlenose_whale'),
    outline: phylopic('488786ba-dc77-4811-9d1e-048a1a2f3b7a'),
    author: 'Not named',
    licence: 'CC0 1.0',
  },
}
