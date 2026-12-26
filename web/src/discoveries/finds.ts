import type { Language } from '../types'

/** One real thing on the way down. Where each number and fact comes from is in `sources.ts`. */
export interface Find {
  /** Also the name of the photo file. */
  id: string
  /** Metres below the surface. */
  depth: number
  name: Record<Language, string>
  /** One sentence of at most about 12 words. */
  fact: Record<Language, string>
  photo: {
    /** Who made it, as shown under the picture. */
    credit: string
    /** Set when the licence asks to be named. The others are in the public domain. */
    licence?: string
    /** The part that must stay visible when the picture is cropped, as a CSS position. */
    focus?: string
  }
}

/** Everything there is to find, from the surface down. */
export const FINDS: readonly Find[] = [
  {
    id: 'aquarius',
    depth: 19,
    name: { nb: 'Aquarius', en: 'Aquarius' },
    fact: {
      nb: 'Et laboratorium under vann der forskere bor i flere dager.',
      en: 'An underwater lab where scientists live for days at a time.',
    },
    photo: { credit: 'NASA', focus: '45% 50%' },
  },
  {
    id: 'vasa',
    depth: 32,
    name: { nb: 'Vasa', en: 'Vasa' },
    fact: {
      nb: 'Skipet sank i 1628 etter å ha seilt bare 1300 meter.',
      en: 'The ship sank in 1628 after sailing only 1,300 meters.',
    },
    photo: { credit: 'JavierKohen', licence: 'CC BY-SA 3.0', focus: '62% 50%' },
  },
  {
    id: 'lunde',
    depth: 60,
    name: { nb: 'Lunde', en: 'Atlantic puffin' },
    fact: {
      nb: 'Den kan bære mer enn ti fisk i nebbet samtidig.',
      en: 'It can carry more than ten fish in its bill at once.',
    },
    photo: { credit: 'Giles Laurent', licence: 'CC BY-SA 4.0', focus: '50% 50%' },
  },
  {
    id: 'uss-monitor',
    depth: 70,
    name: { nb: 'USS Monitor', en: 'USS Monitor' },
    fact: {
      nb: 'Skipet hadde et kanontårn som kunne snurre helt rundt.',
      en: 'This ship had a gun turret that could turn all around.',
    },
    photo: { credit: 'James F. Gibson, 1862', focus: '25% 50%' },
  },
  {
    id: 'drakefisk',
    depth: 103,
    name: { nb: 'Drakefisk', en: 'Lionfish' },
    fact: {
      nb: 'De lange piggene på ryggen er giftige.',
      en: 'The long spines on its back are venomous.',
    },
    photo: { credit: 'Jens Petersen', licence: 'CC BY 2.5', focus: '40% 50%' },
  },
  {
    id: 'britannic',
    depth: 122,
    name: { nb: 'Britannic', en: 'Britannic' },
    fact: {
      nb: 'Titanics søsterskip er dobbelt så langt som havet er dypt her.',
      en: "Titanic's sister ship is twice as long as this water is deep.",
    },
    photo: { credit: 'Allan C. Green', focus: '92% 50%' },
  },
  {
    id: 'steinbit',
    depth: 150,
    name: { nb: 'Steinbit', en: 'Atlantic wolffish' },
    fact: {
      nb: 'Den bytter ut tennene sine hvert år.',
      en: 'It grows new teeth every year.',
    },
    photo: { credit: 'Norm Despres, NOAA', focus: '56% 50%' },
  },
  {
    id: 'sjokreps',
    depth: 180,
    name: { nb: 'Sjøkreps', en: 'Norway lobster' },
    fact: {
      nb: 'Den graver en hule i leira og gjemmer seg der.',
      en: 'It digs a burrow in the mud and hides there.',
    },
    photo: { credit: 'Hans Hillewaert', licence: 'CC BY-SA 4.0', focus: '30% 50%' },
  },
  {
    id: 'polarlomvi',
    depth: 210,
    name: { nb: 'Polarlomvi', en: 'Thick-billed murre' },
    fact: {
      nb: 'Denne fuglen kan fly, og den kan dykke helt hit.',
      en: 'This bird can fly, and it can dive all the way here.',
    },
    photo: { credit: 'AWeith', licence: 'CC BY-SA 4.0', focus: '15% 50%' },
  },
  {
    id: 'hms-edinburgh',
    depth: 245,
    name: { nb: 'HMS Edinburgh', en: 'HMS Edinburgh' },
    fact: {
      nb: 'I 1981 hentet dykkere opp 431 gullbarrer fra dette skipet.',
      en: 'In 1981, divers brought up 431 gold bars from this ship.',
    },
    photo: { credit: 'Royal Navy', focus: '12% 50%' },
  },
  {
    id: 'breiflabb',
    depth: 275,
    name: { nb: 'Breiflabb', en: 'Anglerfish' },
    fact: {
      nb: 'Den har sin egen fiskestang på hodet, med agn ytterst.',
      en: 'It has its own fishing rod on its head, with bait.',
    },
    photo: { credit: 'Olga1969', licence: 'CC BY 4.0', focus: '48% 50%' },
  },
  {
    id: 'troll-a',
    depth: 303,
    name: { nb: 'Troll A', en: 'Troll A' },
    fact: {
      nb: 'Plattformen er 472 meter høy og står på havbunnen her.',
      en: 'The platform is 472 meters tall and stands on the seabed here.',
    },
    photo: { credit: 'Tommy Ellingsen, Norsk olje og gass', licence: 'CC BY-SA 2.0', focus: '78% 50%' },
  },
  {
    id: 'rostrevet',
    depth: 370,
    name: { nb: 'Røstrevet', en: 'Røst Reef' },
    fact: {
      nb: 'Verdens største korallrev i kaldt vann, rundt 45 kilometer langt.',
      en: "The world's largest cold-water coral reef, about 45 kilometers long.",
    },
    photo: { credit: 'NOAA Ocean Explorer', licence: 'CC BY-SA 2.0', focus: '55% 50%' },
  },
  {
    id: 'havmus',
    depth: 420,
    name: { nb: 'Havmus', en: 'Rabbit fish' },
    fact: {
      nb: 'Halen er lang og tynn som en pisk.',
      en: 'Its tail is long and thin like a whip.',
    },
    photo: { credit: 'Viktor V. Grøtan', licence: 'CC BY 4.0', focus: '45% 50%' },
  },
  {
    id: 'uss-macon',
    depth: 457,
    name: { nb: 'USS Macon', en: 'USS Macon' },
    fact: {
      nb: 'Et luftskip som sendte ut og hentet inn små fly i lufta.',
      en: 'An airship that launched and caught small planes in the air.',
    },
    photo: { credit: 'U.S. Navy, 1933', focus: '58% 50%' },
  },
  {
    id: 'panserknurr',
    depth: 493,
    name: { nb: 'Panserknurr', en: 'Armored sea robin' },
    fact: {
      nb: 'Den leter etter mat med trådene foran munnen.',
      en: 'It feels for food with the whiskers in front of its mouth.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '52% 50%' },
  },
  {
    id: 'eremittkrabbe',
    depth: 529,
    name: { nb: 'Eremittkrabbe', en: 'Hermit crab' },
    fact: {
      nb: 'En sjøanemone bygger skallet større etter hvert som krabben vokser.',
      en: 'A sea anemone builds the shell bigger as the crab grows.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '42% 50%' },
  },
  {
    id: 'keiserpingvin',
    depth: 564,
    name: { nb: 'Keiserpingvin', en: 'Emperor penguin' },
    fact: {
      nb: 'Ingen annen fugl er målt så dypt under vann.',
      en: 'No other bird has been recorded this deep.',
    },
    photo: { credit: 'Ian Duffy', licence: 'CC BY 2.0', focus: '50% 50%' },
  },
  {
    id: 'dykkerdrakt',
    depth: 610,
    name: { nb: 'Panserdrakt', en: 'Armored diving suit' },
    fact: {
      nb: 'I denne drakten gikk en dykker ned hit i 2006.',
      en: 'A diver came down here in this suit in 2006.',
    },
    photo: { credit: 'Chelsea Kennedy, U.S. Navy', focus: '40% 20%' },
  },
  {
    id: 'fluefanger',
    depth: 653,
    name: { nb: 'Fluefanger-anemone', en: 'Venus flytrap anemone' },
    fact: {
      nb: 'Den klapper sammen rundt maten, som en kjøttetende plante.',
      en: 'It folds up around its food, like a meat-eating plant.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '38% 50%' },
  },
  {
    id: 'hoggormfisk',
    depth: 701,
    name: { nb: 'Hoggormfisk', en: "Sloane's viperfish" },
    fact: {
      nb: 'Den har et lite lys på ryggen som lokker til seg mat.',
      en: 'A small light on its back lures food closer.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '96% 50%' },
  },
  {
    id: 'nr-1',
    depth: 724,
    name: { nb: 'NR-1', en: 'NR-1' },
    fact: {
      nb: 'En atomdrevet ubåt med hjul til å kjøre på havbunnen.',
      en: 'A nuclear submarine with wheels for driving on the seabed.',
    },
    photo: { credit: 'Peter D. Sundberg, U.S. Navy', focus: '42% 50%' },
  },
  {
    id: 'uss-independence',
    depth: 792,
    name: { nb: 'USS Independence', en: 'USS Independence' },
    fact: {
      nb: 'Hangarskipet står rett opp, og mye av dekket er helt.',
      en: 'The aircraft carrier sits upright, with much of its deck intact.',
    },
    photo: { credit: 'U.S. Navy, 1943', focus: '4% 50%' },
  },
  {
    id: 'pannekakeblekksprut',
    depth: 814,
    name: { nb: 'Pannekakeblekksprut', en: 'Flapjack octopus' },
    fact: {
      nb: 'Den ligger flat som en pannekake når den hviler på bunnen.',
      en: 'It lies flat as a pancake when it rests on the seabed.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '60% 50%' },
  },
  {
    id: 'vampyrblekksprut',
    depth: 860,
    name: { nb: 'Vampyrblekksprut', en: 'Vampire squid' },
    fact: {
      nb: 'Den spiser små rester som daler ned som snø.',
      en: 'It eats tiny scraps that drift down like snow.',
    },
    photo: { credit: 'Monterey Bay National Marine Sanctuary, NOAA', focus: '55% 50%' },
  },
  {
    id: 'bathysphere',
    depth: 923,
    name: { nb: 'Bathysphere', en: 'Bathysphere' },
    fact: {
      nb: 'I 1934 ble to menn senket ned hit i en slik stålkule.',
      en: 'Two men were lowered here in 1934 in a steel ball.',
    },
    photo: { credit: 'Mike Cole', licence: 'CC BY 2.0', focus: '45% 50%' },
  },
  {
    id: 'kjempeisopod',
    depth: 984,
    name: { nb: 'Kjempeisopod', en: 'Giant isopod' },
    fact: {
      nb: 'Den er i slekt med skrukketrollene du finner i hagen.',
      en: 'It is related to the pill bugs you find in the garden.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '72% 50%' },
  },
  {
    id: 'seaglider',
    depth: 1000,
    name: { nb: 'Seaglider', en: 'Seaglider' },
    fact: {
      nb: 'En robot uten propell som glir gjennom havet i flere måneder.',
      en: 'A robot with no propeller that glides through the sea for months.',
    },
    photo: { credit: 'Matthew Grund', licence: 'CC BY-SA 3.0', focus: '50% 50%' },
  },
  {
    id: 'ranglefisk',
    depth: 1102,
    name: { nb: 'Ranglefisk', en: 'Batfish' },
    fact: {
      nb: 'Sett ovenfra ligner finnene på flaggermusvinger.',
      en: 'From above, its fins look like bat wings.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '55% 50%' },
  },
  {
    id: 'sjopolse',
    depth: 1203,
    name: { nb: 'Svømmende sjøpølse', en: 'Swimming sea cucumber' },
    fact: {
      nb: 'Den kalles også «det hodeløse kyllingmonsteret».',
      en: 'It is also called the “headless chicken monster.”',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '58% 50%' },
  },
  {
    id: 'sognefjorden',
    depth: 1303,
    name: { nb: 'Sognefjorden', en: 'Sognefjord' },
    fact: {
      nb: 'Her er bunnen av Norges dypeste fjord.',
      en: "This is the bottom of Norway's deepest fjord.",
    },
    photo: { credit: 'Per Olav Bøyum', licence: 'CC BY 2.0', focus: '50% 50%' },
  },
  {
    id: 'kolonimanet',
    depth: 1531,
    name: { nb: 'Kolonimanet', en: 'Siphonophore' },
    fact: {
      nb: 'Den ser ut som ett dyr, men er mange som henger sammen.',
      en: 'It looks like one animal, but it is many joined together.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '40% 50%' },
  },
  {
    id: 'storfinneblekksprut',
    depth: 1961,
    name: { nb: 'Storfinneblekksprut', en: 'Bigfin squid' },
    fact: {
      nb: 'Armene kan bli flere meter lange.',
      en: 'Its arms can grow several meters long.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '60% 50%' },
  },
  {
    id: 'sjopadde',
    depth: 2362,
    name: { nb: 'Sjøpadde', en: 'Sea toad' },
    fact: {
      nb: 'Den kan gå på havbunnen med finnene.',
      en: 'It can walk on the seabed with its fins.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '60% 50%' },
  },
  {
    id: 'nebbhval',
    depth: 2992,
    name: { nb: 'Blekhodenebbhval', en: "Cuvier's beaked whale" },
    fact: {
      nb: 'Hvalen kan holde pusten i over to timer.',
      en: 'This whale can hold its breath for more than two hours.',
    },
    photo: { credit: 'Charles Davies', licence: 'CC BY-SA 4.0', focus: '20% 50%' },
  },
  {
    id: 'endurance',
    depth: 3008,
    name: { nb: 'Endurance', en: 'Endurance' },
    fact: {
      nb: 'Skipet ble bygd i Sandefjord og funnet igjen i 2022.',
      en: 'The ship was built in Norway and found again in 2022.',
    },
    photo: { credit: 'Frank Hurley, 1915', focus: '50% 50%' },
  },
  {
    id: 'gylden-kule',
    depth: 3300,
    name: { nb: 'Den gylne kula', en: 'The golden orb' },
    fact: {
      nb: 'Dette er foten til en sjøanemone, men det visste ingen før 2026.',
      en: 'This is the foot of a sea anemone, a mystery until 2026.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '55% 50%' },
  },
  {
    id: 'titanic',
    depth: 3800,
    name: { nb: 'Titanic', en: 'Titanic' },
    fact: {
      nb: 'Vraket ligger i to deler, omtrent 600 meter fra hverandre.',
      en: 'The wreck lies in two parts, about 600 meters apart.',
    },
    photo: { credit: 'NOAA, IFE, URI, 2004', focus: '50% 50%' },
  },
  {
    id: 'rakettmotor',
    depth: 4267,
    name: { nb: 'Rakettmotor', en: 'Rocket engine' },
    fact: {
      nb: 'Motorer fra måneraketten lå her til de ble hentet i 2013.',
      en: 'Engines from the moon rocket lay here until 2013.',
    },
    photo: { credit: 'NASA', focus: '45% 50%' },
  },
  {
    id: 'casper',
    depth: 4290,
    name: { nb: 'Casper-blekksprut', en: 'Casper octopus' },
    fact: {
      nb: 'Ingen kjente dette dyret før det ble filmet i 2016.',
      en: 'Nobody knew this animal until it was filmed in 2016.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '50% 50%' },
  },
  {
    id: 'liberty-bell-7',
    depth: 4890,
    name: { nb: 'Liberty Bell 7', en: 'Liberty Bell 7' },
    fact: {
      nb: 'Romkapselen sank i 1961 og ble hentet opp i 1999.',
      en: 'This space capsule sank in 1961 and was raised in 1999.',
    },
    photo: { credit: 'NASA', focus: '50% 50%' },
  },
  {
    id: 'samuel-b-roberts',
    depth: 6865,
    name: { nb: 'USS Samuel B. Roberts', en: 'USS Samuel B. Roberts' },
    fact: {
      nb: 'Dette er det dypeste skipsvraket noen har funnet.',
      en: 'This is the deepest shipwreck anyone has found.',
    },
    photo: { credit: 'Victor Vescovo', licence: 'CC BY-SA 4.0', focus: '60% 40%' },
  },
  {
    id: 'ringbuk',
    depth: 8336,
    name: { nb: 'Ringbuk', en: 'Snailfish' },
    fact: {
      nb: 'Ingen har filmet en fisk dypere enn dette.',
      en: 'No one has filmed a fish deeper than this.',
    },
    photo: { credit: 'OldMateWA', licence: 'CC BY-SA 4.0', focus: '50% 50%' },
  },
  {
    id: 'challengerdypet',
    depth: 10935,
    name: { nb: 'Challengerdypet', en: 'Challenger Deep' },
    fact: {
      nb: 'Det dypeste stedet i havet fikk sitt første besøk i 1960.',
      en: 'The deepest place in the sea had its first visitors in 1960.',
    },
    photo: { credit: 'U.S. Navy', focus: '50% 50%' },
  },
]
