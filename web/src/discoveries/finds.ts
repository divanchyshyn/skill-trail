import type { Language } from '../types'

/** One real thing on the way down. Where each number and fact comes from is in `sources.ts`. */
export interface Find {
  /** Also the name of the photo file. */
  id: string
  /** Metres below the surface. */
  depth: number
  name: Record<Language, string>
  /** Three or four short sentences. The first one can stand alone. */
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
      nb: 'Et laboratorium under vann der forskere bor i flere dager. I gulvet er det et hull rett ut i havet. Lufttrykket inne holder vannet ute. Astronauter har også trent her.',
      en: 'An underwater lab where scientists live for days at a time. A hole in the floor opens straight into the sea. The air pressure inside keeps the water out. Astronauts have trained here too.',
    },
    photo: { credit: 'NASA', focus: '45% 50%' },
  },
  {
    id: 'vasa',
    depth: 32,
    name: { nb: 'Vasa', en: 'Vasa' },
    fact: {
      nb: 'Skipet sank i 1628 etter å ha seilt bare 1300 meter. Et vindkast la det på siden, og vannet rant inn gjennom kanonlukene. Det lå på bunnen i 333 år. Nå står det på museum i Stockholm.',
      en: 'The ship sank in 1628 after sailing only 1,300 meters. Wind tipped it over, and water poured in through the gun ports. It lay on the bottom for 333 years. Now it stands in a museum in Stockholm.',
    },
    photo: { credit: 'JavierKohen', licence: 'CC BY-SA 3.0', focus: '62% 50%' },
  },
  {
    id: 'lunde',
    depth: 60,
    name: { nb: 'Lunde', en: 'Atlantic puffin' },
    fact: {
      nb: 'Den kan bære mer enn ti fisk i nebbet samtidig. Tunga holder dem fast mens den fanger flere. Under vann bruker den vingene som årer og føttene som ror.',
      en: 'It can carry more than ten fish in its bill at once. Its tongue holds them in place while it catches more. Underwater it paddles with its wings and steers with its feet.',
    },
    photo: { credit: 'Giles Laurent', licence: 'CC BY-SA 4.0', focus: '50% 50%' },
  },
  {
    id: 'uss-monitor',
    depth: 70,
    name: { nb: 'USS Monitor', en: 'USS Monitor' },
    fact: {
      nb: 'Skipet hadde et kanontårn som kunne snurre helt rundt. Dampmaskiner dreide det en hel runde på under et halvt minutt. Skipet sank i en storm i 1862. Tårnet ble hentet opp i 2002.',
      en: 'This ship had a gun turret that could turn all around. Steam engines turned it full circle in less than half a minute. The ship sank in a storm in 1862. The turret was raised in 2002.',
    },
    photo: { credit: 'James F. Gibson, 1862', focus: '25% 50%' },
  },
  {
    id: 'drakefisk',
    depth: 103,
    name: { nb: 'Drakefisk', en: 'Lionfish' },
    fact: {
      nb: 'De lange piggene på ryggen er giftige. Stripene advarer andre dyr. Den blåser vann mot små fisker, så de snur seg mot den. Så sluker den dem i ett jafs.',
      en: 'The long spines on its back are venomous. Its stripes are a warning to other animals. It blows water at small fish so that they turn to face it. Then it swallows them in one gulp.',
    },
    photo: { credit: 'Jens Petersen', licence: 'CC BY 2.5', focus: '40% 50%' },
  },
  {
    id: 'britannic',
    depth: 122,
    name: { nb: 'Britannic', en: 'Britannic' },
    fact: {
      nb: 'Titanics søsterskip er dobbelt så langt som havet er dypt her. Det var sykehusskip i første verdenskrig. I 1916 gikk det på en mine og sank på 55 minutter. Nesten alle om bord ble reddet.',
      en: "Titanic's sister ship is twice as long as this water is deep. It was a hospital ship in World War I. In 1916 it hit a mine and sank in 55 minutes. Almost everyone on board was saved.",
    },
    photo: { credit: 'Allan C. Green', focus: '92% 50%' },
  },
  {
    id: 'steinbit',
    depth: 150,
    name: { nb: 'Steinbit', en: 'Atlantic wolffish' },
    fact: {
      nb: 'Den bytter ut tennene sine hvert år. Den trenger sterke tenner, for den knuser skjell, krabber og kråkeboller. Blodet har et naturlig frostmiddel, så den tåler iskaldt vann.',
      en: 'It grows new teeth every year. It needs strong ones to crush clams, crabs, and sea urchins. Its blood has a natural antifreeze, so it can live in icy water.',
    },
    photo: { credit: 'Norm Despres, NOAA', focus: '56% 50%' },
  },
  {
    id: 'sjokreps',
    depth: 180,
    name: { nb: 'Sjøkreps', en: 'Norway lobster' },
    fact: {
      nb: 'Den graver en hule i leira og gjemmer seg der. Hula har ofte både en inngang og en utgang. De store øynene er så følsomme at lys kan skade dem.',
      en: 'It digs a burrow in the mud and hides there. The burrow often has both a front door and a back door. Its big eyes are so sensitive that light can harm them.',
    },
    photo: { credit: 'Hans Hillewaert', licence: 'CC BY-SA 4.0', focus: '30% 50%' },
  },
  {
    id: 'polarlomvi',
    depth: 210,
    name: { nb: 'Polarlomvi', en: 'Thick-billed murre' },
    fact: {
      nb: 'Denne fuglen kan fly, og den kan dykke helt hit. Under vann slår den med vingene, som om den flyr. Den kan holde pusten i opptil fire minutter.',
      en: 'This bird can fly, and it can dive all the way here. Underwater it beats its wings as if it were flying. It can hold its breath for up to four minutes.',
    },
    photo: { credit: 'AWeith', licence: 'CC BY-SA 4.0', focus: '15% 50%' },
  },
  {
    id: 'hms-edinburgh',
    depth: 245,
    name: { nb: 'HMS Edinburgh', en: 'HMS Edinburgh' },
    fact: {
      nb: 'I 1981 hentet dykkere opp 431 gullbarrer fra dette skipet. Gullet var betaling for krigsutstyr. Dykkerne måtte skjære hull i det tykke panseret. Mellom dykkene bodde de i et trykkammer av stål.',
      en: 'In 1981, divers brought up 431 gold bars from this ship. The gold was payment for war supplies. The divers had to cut a hole in the thick armor. Between dives they lived in a steel pressure chamber.',
    },
    photo: { credit: 'Royal Navy', focus: '12% 50%' },
  },
  {
    id: 'breiflabb',
    depth: 275,
    name: { nb: 'Breiflabb', en: 'Anglerfish' },
    fact: {
      nb: 'Den har sin egen fiskestang på hodet, med agn ytterst. Den ligger stille på bunnen og rører på stanga. Kommer en fisk for nær, blir den sugd inn i det store gapet.',
      en: 'It has its own fishing rod on its head, with bait. It lies still on the seabed and wiggles the rod. A fish that comes too close is sucked into its huge mouth.',
    },
    photo: { credit: 'Olga1969', licence: 'CC BY 4.0', focus: '48% 50%' },
  },
  {
    id: 'troll-a',
    depth: 303,
    name: { nb: 'Troll A', en: 'Troll A' },
    fact: {
      nb: 'Plattformen er 472 meter høy og står på havbunnen her. Ti slepebåter trakk den ut i 1995. Ingen har flyttet et høyere byggverk. Heisen ned til bunnen bruker ni minutter.',
      en: 'The platform is 472 meters tall and stands on the seabed here. Ten tugboats towed it out in 1995. Nothing taller has ever been moved. The elevator to the bottom takes nine minutes.',
    },
    photo: { credit: 'Tommy Ellingsen, Norsk olje og gass', licence: 'CC BY-SA 2.0', focus: '78% 50%' },
  },
  {
    id: 'rostrevet',
    depth: 370,
    name: { nb: 'Røstrevet', en: 'Røst Reef' },
    fact: {
      nb: 'Verdens største korallrev i kaldt vann, rundt 45 kilometer langt. Koraller er små dyr som bygger harde skall. Nye dyr bygger oppå de gamle, og slik vokser revet. Det ble oppdaget først i 2002.',
      en: "The world's largest cold-water coral reef, about 45 kilometers long. Corals are tiny animals that build hard skeletons. New ones build on top of the old ones, so the reef grows. It was not discovered until 2002.",
    },
    photo: { credit: 'NOAA Ocean Explorer', licence: 'CC BY-SA 2.0', focus: '55% 50%' },
  },
  {
    id: 'havmus',
    depth: 420,
    name: { nb: 'Havmus', en: 'Rabbit fish' },
    fact: {
      nb: 'Halen er lang og tynn som en pisk. Med de store finnene ser den ut til å fly gjennom vannet. På ryggen har den en giftig pigg. Den er i slekt med haiene.',
      en: 'Its tail is long and thin like a whip. With its big fins, it seems to fly through the water. It has a venomous spine on its back. It is related to sharks.',
    },
    photo: { credit: 'Viktor V. Grøtan', licence: 'CC BY 4.0', focus: '45% 50%' },
  },
  {
    id: 'uss-macon',
    depth: 457,
    name: { nb: 'USS Macon', en: 'USS Macon' },
    fact: {
      nb: 'Et luftskip som sendte ut og hentet inn små fly i lufta. Hvert fly hadde en krok på toppen. Piloten måtte fly like fort som skipet og hekte seg fast. Luftskipet var nesten like langt som Titanic.',
      en: "An airship that launched and caught small planes in the air. Each plane had a hook on top. The pilot had to match the airship's speed and hook on. The airship was almost as long as Titanic.",
    },
    photo: { credit: 'U.S. Navy, 1933', focus: '58% 50%' },
  },
  {
    id: 'panserknurr',
    depth: 493,
    name: { nb: 'Panserknurr', en: 'Armored sea robin' },
    fact: {
      nb: 'Den leter etter mat med trådene foran munnen. Trådene kan smake det som ligger på bunnen. Den går på stive finnestråler. Harde beinplater dekker kroppen som en rustning.',
      en: 'It feels for food with the whiskers in front of its mouth. The whiskers can taste what lies on the seabed. It walks on stiff fin rays. Bony plates cover its body like armor.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '52% 50%' },
  },
  {
    id: 'eremittkrabbe',
    depth: 529,
    name: { nb: 'Eremittkrabbe', en: 'Hermit crab' },
    fact: {
      nb: 'En sjøanemone bygger skallet større etter hvert som krabben vokser. Da slipper krabben å lete etter et nytt. Anemonen har brennende tråder som skremmer fiender. Til gjengjeld får den skyss.',
      en: "A sea anemone builds the shell bigger as the crab grows. That way, the crab never has to look for a new one. The anemone's stinging tentacles scare off enemies. In return, it gets a free ride.",
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '42% 50%' },
  },
  {
    id: 'keiserpingvin',
    depth: 564,
    name: { nb: 'Keiserpingvin', en: 'Emperor penguin' },
    fact: {
      nb: 'Ingen annen fugl er målt så dypt under vann. Den kan holde pusten i over en halv time. Vingene er stive luffer, laget for å svømme. Knoklene er massive, så de tåler trykket.',
      en: 'No other bird has been recorded this deep. It can hold its breath for more than half an hour. Its wings are stiff flippers, made for swimming. Its bones are solid, so they can take the pressure.',
    },
    photo: { credit: 'Ian Duffy', licence: 'CC BY 2.0', focus: '50% 50%' },
  },
  {
    id: 'dykkerdrakt',
    depth: 610,
    name: { nb: 'Panserdrakt', en: 'Armored diving suit' },
    fact: {
      nb: 'I denne drakten gikk en dykker ned hit i 2006. Den er av metall og har ledd som kan bøyes. Inne er trykket som på land. Drakten ble laget for å hjelpe til når ubåter skal reddes.',
      en: 'A diver came down here in this suit in 2006. It is made of metal and has joints that bend. Inside, the pressure is the same as on land. The suit was built to help rescue submarine crews.',
    },
    photo: { credit: 'Chelsea Kennedy, U.S. Navy', focus: '40% 20%' },
  },
  {
    id: 'fluefanger',
    depth: 653,
    name: { nb: 'Fluefanger-anemone', en: 'Venus flytrap anemone' },
    fact: {
      nb: 'Den klapper sammen rundt maten, som en kjøttetende plante. Men den er et dyr, ikke en plante. Den snur seg mot strømmen og venter på mat som driver forbi.',
      en: 'It folds up around its food, like a meat-eating plant. But it is an animal, not a plant. It turns to face the current and waits for food to drift by.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '38% 50%' },
  },
  {
    id: 'hoggormfisk',
    depth: 701,
    name: { nb: 'Hoggormfisk', en: "Sloane's viperfish" },
    fact: {
      nb: 'Den har et lite lys på ryggen som lokker til seg mat. De lengste tennene er nesten halvparten så lange som hodet. Gapet blir så stort at den kan sluke store fisker. Etterpå klarer den seg i flere dager uten mat.',
      en: 'A small light on its back lures food closer. Its longest teeth are almost half as long as its head. Its mouth opens so wide that it can swallow big fish. Then it can go for days without food.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '96% 50%' },
  },
  {
    id: 'nr-1',
    depth: 724,
    name: { nb: 'NR-1', en: 'NR-1' },
    fact: {
      nb: 'En atomdrevet ubåt med hjul til å kjøre på havbunnen. Rundt ti personer kunne være om bord i en måned. De hadde verken kjøkken eller dusj. En klo hentet opp ting fra bunnen.',
      en: 'A nuclear submarine with wheels for driving on the seabed. About ten people could stay on board for a month. They had no kitchen and no shower. A claw picked things up from the bottom.',
    },
    photo: { credit: 'Peter D. Sundberg, U.S. Navy', focus: '42% 50%' },
  },
  {
    id: 'uss-independence',
    depth: 792,
    name: { nb: 'USS Independence', en: 'USS Independence' },
    fact: {
      nb: 'Hangarskipet står rett opp, og mye av dekket er helt. Det overlevde to prøver med atombomber i 1946. Fem år senere ble det senket med vilje. Sonaren viste noe som ligner et fly inni.',
      en: 'The aircraft carrier sits upright, with much of its deck intact. It survived two atomic bomb tests in 1946. Five years later, it was sunk on purpose. Sonar showed what looks like a plane inside.',
    },
    photo: { credit: 'U.S. Navy, 1943', focus: '4% 50%' },
  },
  {
    id: 'pannekakeblekksprut',
    depth: 814,
    name: { nb: 'Pannekakeblekksprut', en: 'Flapjack octopus' },
    fact: {
      nb: 'Den ligger flat som en pannekake når den hviler på bunnen. Blir den skremt, slår den med finnene og svømmer unna. Så brer den ut armene og daler ned som en fallskjerm.',
      en: 'It lies flat as a pancake when it rests on the seabed. If something scares it, it flaps its fins and swims away. Then it spreads its arms and sinks like a parachute.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '60% 50%' },
  },
  {
    id: 'vampyrblekksprut',
    depth: 860,
    name: { nb: 'Vampyrblekksprut', en: 'Vampire squid' },
    fact: {
      nb: 'Den spiser små rester som daler ned som snø. To lange, klebrige tråder fanger dem. Blir den skremt, vrenger den armene over kroppen som en kappe. Den kan også sprute ut lysende slim.',
      en: 'It eats tiny scraps that drift down like snow. Two long, sticky threads catch them. When it is scared, it pulls its arms over its body like a cloak. It can also squirt out glowing slime.',
    },
    photo: { credit: 'Monterey Bay National Marine Sanctuary, NOAA', focus: '55% 50%' },
  },
  {
    id: 'bathysphere',
    depth: 923,
    name: { nb: 'Bathysphere', en: 'Bathysphere' },
    fact: {
      nb: 'I 1934 ble to menn senket ned hit i en slik stålkule. Den var under halvannen meter bred. Kula hang i en lang stålvaier fra et skip. I telefonen fortalte mennene hva de så.',
      en: 'Two men were lowered here in 1934 in a steel ball. It was less than one and a half meters wide. The ball hung from a ship on a long steel cable. The men described what they saw by telephone.',
    },
    photo: { credit: 'Mike Cole', licence: 'CC BY 2.0', focus: '45% 50%' },
  },
  {
    id: 'kjempeisopod',
    depth: 984,
    name: { nb: 'Kjempeisopod', en: 'Giant isopod' },
    fact: {
      nb: 'Den er i slekt med skrukketrollene du finner i hagen. Men denne kan bli over 30 centimeter lang. Den spiser døde dyr på havbunnen. Én i et akvarium levde i fem år uten å spise.',
      en: 'It is related to the pill bugs you find in the garden. But this one can grow more than 30 centimeters long. It eats dead animals on the seabed. One in an aquarium lived for five years without eating.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '72% 50%' },
  },
  {
    id: 'seaglider',
    depth: 1000,
    name: { nb: 'Seaglider', en: 'Seaglider' },
    fact: {
      nb: 'En robot uten propell som glir gjennom havet i flere måneder. Den blåser opp en blære for å stige og tømmer den for å synke. Vingene fører den framover. Ved overflaten sender den målingene til en satellitt.',
      en: 'A robot with no propeller that glides through the sea for months. It fills a bladder to rise and empties it to sink. Its wings carry it forward. At the surface, it sends its measurements to a satellite.',
    },
    photo: { credit: 'Matthew Grund', licence: 'CC BY-SA 3.0', focus: '50% 50%' },
  },
  {
    id: 'ranglefisk',
    depth: 1102,
    name: { nb: 'Ranglefisk', en: 'Batfish' },
    fact: {
      nb: 'Sett ovenfra ligner finnene på flaggermusvinger. Den er en dårlig svømmer og går på havbunnen med finnene. Over munnen har den et agn som lokker til seg krabber og reker.',
      en: 'From above, its fins look like bat wings. It is a clumsy swimmer and walks on the seabed with its fins. A lure above its mouth attracts crabs and shrimp.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '55% 50%' },
  },
  {
    id: 'sjopolse',
    depth: 1203,
    name: { nb: 'Svømmende sjøpølse', en: 'Swimming sea cucumber' },
    fact: {
      nb: 'Den kalles også «det hodeløse kyllingmonsteret». Den flakser med finnene for å lette fra bunnen og svømme. Tarmen synes tvers gjennom kroppen. Den spiser rester som ligger i mudderet.',
      en: 'It is also called the “headless chicken monster.” It flaps its fins to lift off the seabed and swim. You can see its gut right through its body. It eats scraps that lie in the mud.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '58% 50%' },
  },
  {
    id: 'sognefjorden',
    depth: 1303,
    name: { nb: 'Sognefjorden', en: 'Sognefjord' },
    fact: {
      nb: 'Her er bunnen av Norges dypeste fjord. Isbreer gravde ut mye av den i istidene. Ytterst mot havet er den bare 100 til 200 meter dyp. Den er også landets lengste, 205 kilometer.',
      en: "This is the bottom of Norway's deepest fjord. Glaciers carved out much of it during the ice ages. Out by the ocean, it is only 100 to 200 meters deep. It is also the longest, at 205 kilometers.",
    },
    photo: { credit: 'Per Olav Bøyum', licence: 'CC BY 2.0', focus: '50% 50%' },
  },
  {
    id: 'kolonimanet',
    depth: 1531,
    name: { nb: 'Kolonimanet', en: 'Siphonophore' },
    fact: {
      nb: 'Den ser ut som ett dyr, men er mange som henger sammen. Noen fanger mat, og andre svømmer. Den lengste som er funnet, var lengre enn en blåhval.',
      en: 'It looks like one animal, but it is many joined together. Some catch food, and others do the swimming. The longest one ever found was longer than a blue whale.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '40% 50%' },
  },
  {
    id: 'storfinneblekksprut',
    depth: 1961,
    name: { nb: 'Storfinneblekksprut', en: 'Bigfin squid' },
    fact: {
      nb: 'Armene kan bli flere meter lange. De stikker rett ut og bøyer seg så, som en albue. Hos den største var armene 20 ganger så lange som kroppen.',
      en: 'Its arms can grow several meters long. They stick straight out and then bend, like elbows. On the largest one, the arms were 20 times as long as the body.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '60% 50%' },
  },
  {
    id: 'sjopadde',
    depth: 2362,
    name: { nb: 'Sjøpadde', en: 'Sea toad' },
    fact: {
      nb: 'Den kan gå på havbunnen med finnene. Den kan til og med gå baklengs. Når den puster inn vann, blir kroppen nesten en tredel større. Over munnen henger et lite agn.',
      en: 'It can walk on the seabed with its fins. It can even walk backward. When it breathes in water, its body swells by almost a third. A small lure hangs above its mouth.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '60% 50%' },
  },
  {
    id: 'nebbhval',
    depth: 2992,
    name: { nb: 'Blekhodenebbhval', en: "Cuvier's beaked whale" },
    fact: {
      nb: 'Hvalen kan holde pusten i over to timer. Det lengste dykket som er målt, varte i 222 minutter. Ingen andre pattedyr dykker så dypt eller så lenge.',
      en: 'This whale can hold its breath for more than two hours. The longest dive ever measured lasted 222 minutes. No other mammal dives as deep or for as long.',
    },
    photo: { credit: 'Charles Davies', licence: 'CC BY-SA 4.0', focus: '20% 50%' },
  },
  {
    id: 'endurance',
    depth: 3008,
    name: { nb: 'Endurance', en: 'Endurance' },
    fact: {
      nb: 'Skipet ble bygd i Sandefjord og funnet igjen i 2022. Isen ved Antarktis knuste det i 1915. Hele mannskapet overlevde. Du kan fortsatt lese navnet bak på skipet.',
      en: 'The ship was built in Norway and found again in 2022. Ice near Antarctica crushed it in 1915. The whole crew survived. You can still read the name on the stern.',
    },
    photo: { credit: 'Frank Hurley, 1915', focus: '50% 50%' },
  },
  {
    id: 'gylden-kule',
    depth: 3300,
    name: { nb: 'Den gylne kula', en: 'The golden orb' },
    fact: {
      nb: 'Dette er foten til en sjøanemone, men det visste ingen før 2026. En undervannsrobot fant den i 2023. Forskerne lurte på om det var et egg eller en svamp. DNA ga svaret.',
      en: 'This is the foot of a sea anemone, a mystery until 2026. An underwater robot found it in 2023. Scientists wondered if it was an egg case or a sponge. Its DNA gave the answer.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '55% 50%' },
  },
  {
    id: 'titanic',
    depth: 3800,
    name: { nb: 'Titanic', en: 'Titanic' },
    fact: {
      nb: 'Vraket ligger i to deler, omtrent 600 meter fra hverandre. Skipet traff et isfjell og sank i 1912. Ingen fant det før i 1985. Baugen er lett å kjenne igjen, men hekken er knust.',
      en: 'The wreck lies in two parts, about 600 meters apart. The ship hit an iceberg and sank in 1912. Nobody found it until 1985. The bow is easy to recognize, but the stern is badly broken.',
    },
    photo: { credit: 'NOAA, IFE, URI, 2004', focus: '50% 50%' },
  },
  {
    id: 'rakettmotor',
    depth: 4267,
    name: { nb: 'Rakettmotor', en: 'Rocket engine' },
    fact: {
      nb: 'Motorer fra måneraketten lå her til de ble hentet i 2013. Fem slike løftet raketten. Sammen brente de nesten 13 tonn drivstoff og oksygen i sekundet. Etter under tre minutter var de ferdige og falt i havet.',
      en: 'Engines from the moon rocket lay here until 2013. Five of them lifted the rocket. Together they burned almost 13 metric tons of fuel and oxygen every second. After less than three minutes, they were done and fell into the sea.',
    },
    photo: { credit: 'NASA', focus: '45% 50%' },
  },
  {
    id: 'casper',
    depth: 4290,
    name: { nb: 'Casper-blekksprut', en: 'Casper octopus' },
    fact: {
      nb: 'Ingen kjente dette dyret før det ble filmet i 2016. Det er så blekt at det ble kalt opp etter spøkelset Casper. Det har ikke fått noe vitenskapelig navn, for ingen har fanget et ennå.',
      en: 'Nobody knew this animal until it was filmed in 2016. It is so pale that it was named after Casper the ghost. It has no scientific name yet, because no one has ever caught one.',
    },
    photo: { credit: 'NOAA Ocean Exploration', focus: '50% 50%' },
  },
  {
    id: 'liberty-bell-7',
    depth: 4890,
    name: { nb: 'Liberty Bell 7', en: 'Liberty Bell 7' },
    fact: {
      nb: 'Romkapselen sank i 1961 og ble hentet opp i 1999. Den landet i havet etter en romferd på 15 minutter. Så røk luka opp for tidlig, og vannet strømmet inn. Astronauten kom seg ut og ble reddet.',
      en: 'This space capsule sank in 1961 and was raised in 1999. It landed in the sea after a 15-minute spaceflight. Then the hatch blew open too early, and water rushed in. The astronaut got out and was rescued.',
    },
    photo: { credit: 'NASA', focus: '50% 50%' },
  },
  {
    id: 'samuel-b-roberts',
    depth: 6865,
    name: { nb: 'USS Samuel B. Roberts', en: 'USS Samuel B. Roberts' },
    fact: {
      nb: 'Dette er det dypeste skipsvraket noen har funnet. Skipet sank i et stort sjøslag i 1944. En liten ubåt som tåler enorme dyp, fant det i 2022. Nøyaktig hvor det ligger, er hemmelig.',
      en: 'This is the deepest shipwreck anyone has found. The ship sank in a big sea battle in 1944. A small submarine built for extreme depths found it in 2022. Its exact position is kept secret.',
    },
    photo: { credit: 'Victor Vescovo', licence: 'CC BY-SA 4.0', focus: '60% 40%' },
  },
  {
    id: 'ringbuk',
    depth: 8336,
    name: { nb: 'Ringbuk', en: 'Snailfish' },
    fact: {
      nb: 'Ingen har filmet en fisk dypere enn dette. Den er dekket av slim i stedet for skjell. Skjelettet er mykt og bøyelig, så det tåler trykket. Fisk kan trolig ikke leve mye dypere.',
      en: 'No one has filmed a fish deeper than this. It is covered in slime instead of scales. Its skeleton is soft and flexible, so it can take the pressure. Fish probably cannot live much deeper.',
    },
    photo: { credit: 'OldMateWA', licence: 'CC BY-SA 4.0', focus: '50% 50%' },
  },
  {
    id: 'challengerdypet',
    depth: 10935,
    name: { nb: 'Challengerdypet', en: 'Challenger Deep' },
    fact: {
      nb: 'Det dypeste stedet i havet fikk sitt første besøk i 1960. To menn satt i en stålkule med 13 centimeter tykke vegger. Turen ned tok nesten fem timer. De ble der i bare 20 minutter.',
      en: 'The deepest place in the sea had its first visitors in 1960. Two men sat in a steel ball with walls 13 centimeters thick. The trip down took almost five hours. They stayed for only 20 minutes.',
    },
    photo: { credit: 'U.S. Navy', focus: '50% 50%' },
  },
]
