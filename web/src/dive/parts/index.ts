import { blueLamps } from './blueLamps'
import { cameraMast } from './cameraMast'
import { coreDrill } from './coreDrill'
import { drone } from './drone'
import type { Fitting, View } from './fitting'
import { hydrophones } from './hydrophones'
import { laserScanner } from './laserScanner'
import { lightBar } from './lightBar'
import { mainPropeller } from './mainPropeller'
import { mappingDrone } from './mappingDrone'
import { positionLights } from './positionLights'
import { robotArm } from './robotArm'
import { sailWings } from './sailWings'
import { sonar } from './sonar'
import { suctionSampler } from './suctionSampler'
import { tiltThrusters } from './tiltThrusters'
import { waterBottles } from './waterBottles'

/** Where the name on the hull is easy to read. */
export const NAME_VIEW: View = { azimuth: 66, elevation: 8, halfWidth: 1.7, target: [0.35, 0.3, 0.6] }

/** Paint is not bolted on: it changes the colours of the boat itself. */
const paint = (view: View): Fitting => ({ view })

/** Everything the Workshop can put on the boat, by the name the server stores. Names never change. */
export const FITTINGS = {
  'light-bar': lightBar,
  'robot-arm': robotArm,
  'yellow-paint': paint({ azimuth: 52, elevation: 9, halfWidth: 2.7, target: [-0.2, 0.1, 0] }),
  drone,
  'camera-mast': cameraMast,
  'tilt-thrusters': tiltThrusters,
  'laser-scanner': laserScanner,
  'bow-stripes': paint({ azimuth: 62, elevation: 8, halfWidth: 1.9, target: [0.4, 0.2, 0.4] }),
  'main-propeller': mainPropeller,
  sonar,
  'mapping-drone': mappingDrone,
  'water-bottles': waterBottles,
  'blue-lamps': blueLamps,
  'core-drill': coreDrill,
  hydrophones,
  'position-lights': positionLights,
  'suction-sampler': suctionSampler,
  'sail-wings': sailWings,
} satisfies Record<string, Fitting>

export type PartId = keyof typeof FITTINGS

/** A later version of the server may know parts that this page does not. */
export function isPart(name: string): name is PartId {
  return Object.hasOwn(FITTINGS, name)
}
