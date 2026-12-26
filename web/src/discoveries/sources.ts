/**
 * Where every depth, fact and photo comes from. The app does not load this file;
 * it is the record for whoever changes a find, and the tests read it.
 *
 * Every page was opened and read in December 2026. The photos were cropped,
 * scaled down and saved as WebP without metadata. Those under a CC BY-SA
 * licence stay under that licence. NOAA, NASA and U.S. Navy photos are in the
 * public domain in the United States.
 */
export interface Source {
  /** Pages that give the depth. */
  depth: readonly string[]
  /** Pages that give the fact. Left out when the depth page says it too. */
  fact?: readonly string[]
  photo: { page: string; author: string; licence: string }
  /** What a reader of the source should know: ranges, conversions, disagreement. */
  note?: string
}

const NOAA = 'NOAA Ocean Exploration'
const PD = 'Public domain'
const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`
const wiki = (page: string) => `https://en.wikipedia.org/wiki/${page}`
const explorer = (path: string) => `https://oceanexplorer.noaa.gov/${path}`

export const SOURCES: Readonly<Record<string, Source>> = {
  aquarius: {
    depth: [wiki('Aquarius_Reef_Base')],
    photo: { page: commons('Aquarius_external.jpg'), author: 'NASA', licence: PD },
    note: '62 ft. Missions last ten days on average.',
  },
  vasa: {
    depth: [wiki('Vasa_(ship)')],
    photo: {
      page: commons('The_Vasa_from_the_Bow.jpg'),
      author: 'JavierKohen',
      licence: 'CC BY-SA 3.0',
    },
    note: 'The ship was raised in 1961 and stands in a museum in Stockholm.',
  },
  lunde: {
    depth: ['https://www.audubon.org/field-guide/bird/atlantic-puffin'],
    fact: [wiki('Atlantic_puffin')],
    photo: {
      page: commons(
        '027_Atlantic_puffin_in_flight_with_mouth_full_of_fishes_Photo_by_Giles_Laurent.jpg',
      ),
      author: 'Giles Laurent',
      licence: 'CC BY-SA 4.0',
    },
    note: 'Can dive to about 200 ft (61 m), and carries a dozen small fish at once.',
  },
  'uss-monitor': {
    depth: ['https://monitor.noaa.gov/shipwrecks/uss_monitor.html'],
    fact: [wiki('USS_Monitor')],
    photo: {
      page: commons('James_River,_Va._Deck_and_turret_of_U.S.S._Monitor_LCCN2011647352.jpg'),
      author: 'James F. Gibson, Library of Congress',
      licence: PD,
    },
    note: 'The page says 230 ft in the text and 240 ft in the table: 70 to 73 m.',
  },
  drakefisk: {
    depth: [explorer('multimedia/explorations-24pr-usvi-biotech-gallery-media-lionfish/')],
    fact: ['https://oceanservice.noaa.gov/facts/lionfish.html', wiki('Pterois')],
    photo: {
      page: commons('Pterois_volitans_Manado-e_edit.jpg'),
      author: 'Jens Petersen, edited by Olegiwit and Fir0002',
      licence: 'CC BY 2.5',
    },
    note: 'The photo is of the same kind of fish in shallower water.',
  },
  britannic: {
    depth: [wiki('HMHS_Britannic')],
    photo: { page: commons('HMHS_Britannic.jpg'), author: 'Allan C. Green', licence: PD },
    note: 'About 400 ft. The ship is 269 m long. Of 1,066 on board, 30 died.',
  },
  steinbit: {
    depth: ['https://www.hi.no/hi/temasider/arter/steinbit'],
    fact: [wiki('Atlantic_wolffish')],
    photo: {
      page: commons('Anarhichas_lupus_head.jpg'),
      author: 'Norm Despres, NOAA',
      licence: PD,
    },
    note: 'Along the coast from 50 to 150 m. It sheds its teeth between October and May.',
  },
  sjokreps: {
    depth: ['https://www.hi.no/hi/temasider/arter/sjokreps'],
    fact: ['https://snl.no/sj%C3%B8kreps', wiki('Nephrops_norvegicus')],
    photo: {
      page: commons('Nephrops_norvegicus.jpg'),
      author: 'Hans Hillewaert',
      licence: 'CC BY-SA 4.0',
    },
    note: 'Lives from 20 to 800 m.',
  },
  polarlomvi: {
    depth: [
      'https://guinnessworldrecords.com/world-records/deepest-dive-by-a-bird-flying',
      'https://agris.fao.org/search/es/records/65dea4a163b8185d9ca8f13b',
    ],
    fact: [wiki('Thick-billed_murre')],
    photo: {
      page: commons("A_Br%C3%BCnnich%27s_guillemot_(Uria_lomvia)_with_prey.jpg"),
      author: 'AWeith',
      licence: 'CC BY-SA 4.0',
    },
  },
  'hms-edinburgh': {
    depth: [
      wiki('HMS_Edinburgh_(16)'),
      'https://www.lbma.org.uk/alchemist/issue-74/salvage-of-the-century-hms-edinburgh-and-her-cargo-of-gold',
      'https://www.forcesnews.com/feature/history-focus-story-hms-edinburghs-sunken-cargo-russian-gold',
    ],
    photo: {
      page: commons('HMS_Edinburgh_(C16)_FL_004169.jpg'),
      author: 'Royal Navy official photographer',
      licence: PD,
    },
    note: '245 m, or 800 ft. Another 29 bars were brought up in 1986.',
  },
  breiflabb: {
    depth: ['https://snl.no/breiflabb'],
    fact: ['https://www.hi.no/hi/temasider/arter/breiflabb'],
    photo: { page: commons('Angler_fish.jpg'), author: 'Olga1969', licence: 'CC BY 4.0' },
    note: 'Lives from the shore down to more than 2,000 m.',
  },
  'troll-a': {
    depth: ['https://equinor.industriminne.no/en/troll-a-giant-move-from-fjord-to-field'],
    fact: [wiki('Troll_A_platform')],
    photo: {
      page: commons('Bes%C3%B8k_Troll_26_(30235200725).jpg'),
      author: 'Tommy Ellingsen, Norsk olje og gass',
      licence: 'CC BY-SA 2.0',
    },
  },
  rostrevet: {
    depth: [wiki('Lophelia_pertusa')],
    fact: ['https://snl.no/korallrev', wiki('R%C3%B8st_Reef')],
    photo: {
      page: commons('Lophelia_pertusa_NOAA.jpg'),
      author: 'NOAA Ocean Explorer',
      licence: 'CC BY-SA 2.0',
    },
    note: 'The reef lies at 300 to 400 m. The photo is of the same coral in the Gulf of Mexico.',
  },
  havmus: {
    depth: ['https://snl.no/havmus', 'https://www.hi.no/hi/temasider/arter/havmus'],
    photo: {
      page: commons('100577506_Chimaera_monstrosa.jpg'),
      author: 'Viktor V. Grøtan',
      licence: 'CC BY 4.0',
    },
    note: 'Most common from 300 to 500 m.',
  },
  'uss-macon': {
    depth: ['https://sanctuaries.noaa.gov/news/press/2010/pr021110.html'],
    fact: ['https://montereybay.noaa.gov/maritime/shipwrecks/macon.html'],
    photo: { page: commons('F9C-2_Sparrowhawk_fighter.jpg'), author: 'U.S. Navy', licence: PD },
    note: 'More than 1,500 ft. The photo shows one of the planes hooking on.',
  },
  panserknurr: {
    depth: [explorer('homepage/ex2503-35/')],
    fact: ['https://sanctuaries.noaa.gov/earthisblue/wk220-armored-searobin.html'],
    photo: { page: explorer('homepage/ex2503-35/'), author: NOAA, licence: PD },
  },
  eremittkrabbe: {
    depth: [explorer('ex2503-37/')],
    fact: [
      'https://archive.oceanexplorer.noaa.gov/okeanos/explorations/ex1504/logs/sept22/sept22.html',
    ],
    photo: { page: explorer('ex2503-37/'), author: NOAA, licence: PD },
  },
  keiserpingvin: {
    depth: ['https://www.guinnessworldrecords.com/world-records/deepest-dive-by-a-bird'],
    fact: [wiki('Emperor_penguin')],
    photo: {
      page: commons('Aptenodytes_forsteri_-Antarctica_-swimming-8.jpg'),
      author: 'Ian Duffy',
      licence: 'CC BY 2.0',
    },
  },
  dykkerdrakt: {
    depth: [
      'https://guinnessworldrecords.com/world-records/457348-deepest-dive-using-an-atmospheric-diving-suit',
      'https://goatlocker.org/resources/cpo/chiefdiver.htm',
    ],
    fact: [wiki('Atmospheric_diving_suit')],
    photo: {
      page: commons('Navy_Diver4.jpg'),
      author: 'Chelsea Kennedy, U.S. Navy',
      licence: PD,
    },
    note: '2,000 ft. The photo is of the diver, Daniel Jackson, on that expedition.',
  },
  fluefanger: {
    depth: [explorer('multimedia/venus-flytrap-anemone/october-calendar/')],
    fact: [wiki('Venus_flytrap_sea_anemone')],
    photo: {
      page: explorer(
        'this-beautiful-venus-flytrap-anemone-was-observed-perched-high-on-the-branches-of-a-bamboo-coral-at-a-depth-of-2766-meters-9075-feet-during-dive-12-of-the-2021-north-atlantic-stepping-stones-exped/',
      ),
      author: NOAA,
      licence: PD,
    },
    note: 'Seen at 653 m. The photo is of another one, at 2,766 m.',
  },
  hoggormfisk: {
    depth: [explorer('ex2503-24/')],
    fact: [
      'https://no.wikipedia.org/wiki/Hoggormfisk',
      'https://www.whoi.edu/ocean-learning-hub/ocean-facts/sloanes-viperfish',
    ],
    photo: { page: explorer('ex2503-24/'), author: NOAA, licence: PD },
  },
  'nr-1': {
    depth: ['https://man.fas.org/dod-101/sys/ship/nr-1.htm'],
    fact: [
      'https://utmsi.utexas.edu/science-and-the-sea/radio-program/nr-1/',
      wiki('American_submarine_NR-1'),
    ],
    photo: {
      page: commons('NR-1_986.jpg'),
      author: 'Peter D. Sundberg, U.S. Navy',
      licence: PD,
    },
    note: 'Design operating depth 2,375 ft. Other pages say about 3,000 ft.',
  },
  'uss-independence': {
    depth: ['https://sanctuaries.noaa.gov/news/press/2015/independence-survey.html'],
    photo: {
      page: commons('USS_Independence_(CVL-22)_in_San_Francisco_Bay_on_15_July_1943_(80-G-74436).jpg'),
      author: 'U.S. Navy',
      licence: PD,
    },
    note: '2,600 ft.',
  },
  pannekakeblekksprut: {
    depth: [
      explorer('multimedia/video-playlist-ex2301-dumbo/attachment/15175/'),
      'https://www.mbari.org/animal/flapjack-octopus/',
    ],
    photo: {
      page: explorer('multimedia/video-playlist-ex2301-dumbo/attachment/15175/'),
      author: NOAA,
      licence: PD,
    },
    note: 'NOAA filmed it at 814 m. MBARI gives 130 to 2,350 m.',
  },
  vampyrblekksprut: {
    depth: ['https://www.mbari.org/animal/vampire-squid/'],
    fact: [wiki('Vampire_squid')],
    photo: {
      page: commons('MBNMS_-_Juvenile_Vampire_Squid_(27667875204).jpg'),
      author: 'National Marine Sanctuaries, NOAA',
      licence: PD,
    },
    note: 'Lives from 600 to 900 m.',
  },
  bathysphere: {
    depth: [wiki('Bathysphere')],
    photo: { page: commons('Bathysphere.jpg'), author: 'Mike Cole', licence: 'CC BY 2.0' },
    note: '3,028 ft on 15 August 1934.',
  },
  kjempeisopod: {
    depth: [
      explorer('multimedia/okeanos-explorations-ex2107-gallery-media-dive09-isopod/'),
    ],
    fact: [explorer('facts/isopod.html'), wiki('Giant_isopod')],
    photo: {
      page: explorer('multimedia/okeanos-explorations-ex2107-gallery-media-dive09-isopod/'),
      author: NOAA,
      licence: PD,
    },
  },
  seaglider: {
    depth: [wiki('Seaglider')],
    photo: {
      page: commons('Seaglider-Surface.jpg'),
      author: 'Matthew Grund',
      licence: 'CC BY-SA 3.0',
    },
    note: 'Made for depths of up to 1,000 m.',
  },
  ranglefisk: {
    depth: [explorer('multimedia/batfish/ex1705-batfish/')],
    fact: [wiki('Ogcocephalidae')],
    photo: { page: explorer('multimedia/batfish/ex1705-batfish/'), author: NOAA, licence: PD },
  },
  sjopolse: {
    depth: [explorer('multimedia/calendar-wallpaper/ex2502-sea-cucumber-1920x1080-1/')],
    fact: [explorer('?p=25934'), wiki('Enypniastes')],
    photo: {
      page: explorer('multimedia/calendar-wallpaper/ex2502-sea-cucumber-1920x1080-1/'),
      author: NOAA,
      licence: PD,
    },
  },
  sognefjorden: {
    depth: ['https://snl.no/Sognefjorden'],
    fact: [wiki('Sognefjord')],
    photo: { page: commons('Vangsnes_1.jpg'), author: 'Per Olav Bøyum', licence: 'CC BY 2.0' },
  },
  kolonimanet: {
    depth: [explorer('multimedia/siphonophore-6/ex1703-siphonophore-1920x1080/')],
    fact: ['https://www.guinnessworldrecords.com/world-records/500063-longest-siphonophore'],
    photo: {
      page: explorer('multimedia/siphonophore-6/ex1703-siphonophore-1920x1080/'),
      author: NOAA,
      licence: PD,
    },
  },
  storfinneblekksprut: {
    depth: [explorer('expedition-feature/okeanos-ex2107-features-bigfin-squid/attachment/5464/')],
    fact: [
      wiki('Bigfin_squid'),
      explorer('okeanos/explorations/ex2107/features/bigfin-squid/bigfin-squid.html'),
    ],
    photo: {
      page: explorer('expedition-feature/okeanos-ex2107-features-bigfin-squid/attachment/5464/'),
      author: NOAA,
      licence: PD,
    },
    note: 'Arms and tentacles are estimated at 4 to 8 m.',
  },
  sjopadde: {
    depth: [
      explorer(
        'this-cute-little-coffinfish-or-sea-toad-in-the-anglerfish-family-chaunacidae-was-seen-at-a-depth-of-2362-meters-7749-feet-during-dive-13-of-the-2021-north-atlantic-stepping-stones-expedition-this/',
      ),
    ],
    fact: [wiki('Chaunacidae')],
    photo: {
      page: explorer(
        'this-cute-little-coffinfish-or-sea-toad-in-the-anglerfish-family-chaunacidae-was-seen-at-a-depth-of-2362-meters-7749-feet-during-dive-13-of-the-2021-north-atlantic-stepping-stones-expedition-this/',
      ),
      author: NOAA,
      licence: PD,
    },
  },
  nebbhval: {
    depth: ['https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0092633'],
    fact: [wiki("Cuvier's_beaked_whale")],
    photo: {
      page: commons('Ziphius_Ligurian_Sea.jpg'),
      author: 'Charles Davies',
      licence: 'CC BY-SA 4.0',
    },
    note: 'The deepest dive is from 2014. The longest, 222 minutes, was another one, reported in 2020.',
  },
  endurance: {
    depth: [
      'https://geographical.co.uk/science-environment/wreck-of-ernest-shackletons-endurance-found',
      'https://www.yachtingworld.com/all-latest-posts/shackletons-endurance-shipwreck-discovered-137147',
    ],
    fact: [wiki('Endurance_(1912_ship)')],
    photo: {
      page: commons('Endurance_under_full_sail_Frank_Hurley_State_Library_NSW_a090012h.jpg'),
      author: 'Frank Hurley',
      licence: PD,
    },
  },
  'gylden-kule': {
    depth: [explorer('?p=1164')],
    fact: ['https://www.ktvu.com/news/noaa-finally-identifies-golden-orb-heres-what-is'],
    photo: {
      page: explorer(
        'this-unidentified-specimen-seen-in-situ-on-a-rocky-outcropping-at-a-depth-of-about-3300-meters-2-miles-was-seen-on-august-30-2023-during-dive-07-of-the-seascape-alaska-5-gulf-of-alaska-remote/',
      ),
      author: NOAA,
      licence: PD,
    },
    note: 'Found in August 2023, explained in April 2026.',
  },
  titanic: {
    depth: [wiki('Wreck_of_the_Titanic')],
    photo: {
      page: commons('Titanic_wreck_bow.jpg'),
      author: 'NOAA, Institute for Exploration, University of Rhode Island',
      licence: PD,
    },
    note: 'About 12,500 ft.',
  },
  rakettmotor: {
    depth: [
      'https://www.astronomy.com/space-exploration/amazon-ceos-team-recovers-apollo-11-engines-from-atlantic-ocean/',
    ],
    fact: [wiki('Rocketdyne_F-1')],
    photo: {
      page: commons('F-1_Engines_Being_Installed.jpg'),
      author: 'NASA Marshall Space Flight Center',
      licence: PD,
    },
    note: 'More than 14,000 ft. The photo shows engines of the same kind before a test.',
  },
  casper: {
    depth: [explorer('?p=23746')],
    photo: { page: explorer('?p=23746'), author: NOAA, licence: PD },
  },
  'liberty-bell-7': {
    depth: ['https://ecolloq.gsfc.nasa.gov/archive/2004-Spring/announce.newport.html'],
    fact: ['https://www.collectspace.com/news/news-072099a.html', wiki('Mercury-Redstone_4')],
    photo: { page: commons('Liberty_Bell_7_1999.jpg'), author: 'NASA', licence: PD },
    note: '16,043 ft.',
  },
  'samuel-b-roberts': {
    depth: ['https://www.guinnessworldrecords.com/world-records/deepest-shipwreck'],
    photo: {
      page: commons(
        'The_bow_of_the_USS_Samuel_B._Roberts,_DE-413_lost_during_the_Battle_off_Samar,_1944.jpg',
      ),
      author: 'Victor Vescovo',
      licence: 'CC BY-SA 4.0',
    },
    note: 'First reported as 6,895 m, later corrected to 6,865 m.',
  },
  ringbuk: {
    depth: [
      'https://www.nhm.ac.uk/discover/news/2023/april/deepest-ever-fish-filmed-depth-8336-metres.html',
    ],
    photo: {
      page: commons('Snailfish_and_cusk_eels.jpg'),
      author: 'OldMateWA',
      licence: 'CC BY-SA 4.0',
    },
    note: 'The photo is of another snailfish, in the Indian Ocean.',
  },
  challengerdypet: {
    depth: ['https://oceanservice.noaa.gov/facts/oceandepth.html'],
    fact: [
      wiki('Trieste_(bathyscaphe)'),
      'https://www.onr.navy.mil/media-center/news-releases/lucky-day-navy-celebrates-60th-anniversary-deepest-ocean-dive',
    ],
    photo: { page: commons('Bathyscaphe_Trieste.jpg'), author: 'U.S. Navy', licence: PD },
    note: 'The photo is of the Trieste, which carried the two who went first. Its walls were 127 mm.',
  },
}
