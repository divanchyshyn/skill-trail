/** Where the depths of the companions come from. Read by people and tests, not by the app. */
export interface CompanionSource {
  /** The deepest and shallowest metres the source gives. */
  known: readonly [from: number, to: number]
  depth: string
  note?: string
}

const fishbase = (name: string) => `https://www.fishbase.se/summary/${name}.html`
const wikipedia = (name: string) => `https://en.wikipedia.org/wiki/${name}`

export const COMPANION_SOURCES: Record<string, CompanionSource> = {
  sild: {
    known: [0, 364],
    depth: fishbase('Clupea-harengus'),
    note: 'Usually above 200 m.',
  },
  storkrill: {
    known: [100, 600],
    depth: 'https://www.sealifebase.ca/summary/27324',
    note: 'Has light organs of its own: https://en.wikipedia.org/wiki/Meganyctiphanes_norvegica',
  },
  makrell: {
    known: [0, 1000],
    depth: fishbase('Scomber-scombrus'),
    note: 'Usually above 200 m.',
  },
  kolmule: {
    known: [150, 3000],
    depth: fishbase('Micromesistius-poutassou'),
  },
  'nordlig-lysprikkfisk': {
    known: [0, 1407],
    depth: fishbase('Benthosema-glaciale'),
    note: 'Comes up only at night. Its name: https://snl.no/lysprikkfisker',
  },
  cyclothone: {
    known: [200, 5301],
    depth: fishbase('Cyclothone-microdon'),
    note: 'No Norwegian name was found, so it goes by its scientific one.',
  },
  eurythenes: {
    known: [550, 7800],
    depth: wikipedia('Eurythenes_gryllus'),
    note: 'Probably several species that look alike. Tangloppe is the Norwegian name of the whole order.',
  },
  'marianer-ringbuk': {
    known: [6198, 8178],
    depth: fishbase('Pseudoliparis-swirei'),
    note: 'Ringbuk is the Norwegian name of the family.',
  },
  tangloppe: {
    known: [8000, 10_897],
    depth: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6449124',
    note: 'Hirondellea gigas, found on the floor of the deepest trench.',
  },
  brennmanet: {
    known: [0, 20],
    depth: wikipedia('Lion%27s_mane_jellyfish'),
  },
  glassmanet: {
    known: [0, 1250],
    depth: 'https://www.sealifebase.se/summary/44404',
  },
  lobekammanet: {
    known: [0, 1000],
    depth: wikipedia('Bolinopsis_infundibulum'),
    note: 'Its name: https://gbif.org/species/2501240',
  },
  kronemanet: {
    known: [14, 2700],
    depth: wikipedia('Periphylla'),
  },
  atolla: {
    known: [1000, 4000],
    depth: wikipedia('Atolla_wyvillei'),
    note: 'No Norwegian name was found, so it goes by its scientific one.',
  },
}
