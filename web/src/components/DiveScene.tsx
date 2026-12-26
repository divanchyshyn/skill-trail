import { useEffect, useRef, useState } from 'react'

import { readStored, writeStored } from '../device'
import type { BoatFocus, BoatLook, BookStation, Company, MountedDive, Passer } from '../dive'
import { waterColour } from '../dive/waterColour'
import { StationPicture } from './StationPicture'

/** The depth the reader last saw on this device. Pages logged since then play as a descent. */
export const SEEN_DEPTH_KEY = 'seen-depth'
/** The last picture of the dive. It shows at once while the 3D scene is built, and in its place. */
export const PICTURE_KEY = 'picture'

export function storedPicture(): string | null {
  const stored = readStored(PICTURE_KEY)
  return typeof stored === 'string' && stored.startsWith('data:image/') ? stored : null
}

const PICTURE_WIDTH = 480
/** A phone may take the graphics away from a page in the background. How often to ask for them back. */
const MOST_RETURNS = 3
const RETURN_MS = 1_500
/** When the camera is almost back from the Workshop, for a reader in a hurry, and when it surely is. */
const PICTURE_DELAYS_MS = [800, 3_000]

/** Where a visit starts: at the depth seen last, or at the true one if pages were removed. */
export function firstDepth(depth: number): number {
  const seen = readStored(SEEN_DEPTH_KEY)
  return typeof seen === 'number' && seen >= 0 && seen < depth ? seen : depth
}

/** Plain water in the colours of this depth, for when there is no picture. */
function waterColours(depth: number): string {
  return `linear-gradient(${waterColour(Math.max(0, depth - 12))}, ${waterColour(depth + 25)})`
}

interface DiveSceneProps {
  /** Where the boat belongs. */
  depth: number
  /** Where it is only for a visit, or null. Going there and back is a cut, not a descent. */
  visit: number | null
  /** The research station to see where the boat is, or null. */
  station: BookStation | null
  /** False while another screen covers the picture. */
  active: boolean
  look: BoatLook
  /** What the camera is turned to, or null for the usual view. */
  focus: BoatFocus | null
  /** The depth to show in words, for every metre of a descent. */
  onDepth: (depth: number) => void
  /** The boat has come down to this depth, and the reader has seen it. */
  onArrive: (depth: number) => void
  /** Who swims by from time to time, or nobody. */
  passer: Passer | null
  onPass: (id: string | null) => void
  /** Who stays around the boat. */
  company: Company
  onCompany: (ids: readonly string[]) => void
}

/**
 * The submarine at the current depth. The 3D code is downloaded only here, and
 * everything around it works without it.
 */
export function DiveScene({
  depth,
  visit,
  station,
  active,
  look,
  focus,
  onDepth,
  onArrive,
  passer,
  onPass,
  company,
  onCompany,
}: DiveSceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const [from] = useState(() => firstDepth(depth))
  const [picture, setPicture] = useState(storedPicture)
  const [scene, setScene] = useState<MountedDive | null>(null)
  const [plain, setPlain] = useState(false)
  /** How many times the 3D scene was lost after it had worked. */
  const [losses, setLosses] = useState(0)
  const [returns, setReturns] = useState(0)
  const sentTo = useRef(from)
  const visiting = useRef(false)
  // The caller makes these anew each time, so compare what is in them.
  const lookKey = JSON.stringify({ parts: look.parts, name: look.name })
  const focusKey = JSON.stringify(focus)
  const stationKey = JSON.stringify(station)
  const companyKey = JSON.stringify(company)
  /** The latest look, for a scene that is built later, and what each scene was given. */
  const wanted = useRef(lookKey)
  const worn = useRef<{ scene: MountedDive; lookKey: string } | null>(null)
  const pictured = useRef(lookKey)
  const keepPicture = useRef<() => void>(() => undefined)

  // On a new device the first depth is seen in words, long before there is a picture.
  useEffect(() => {
    if (typeof readStored(SEEN_DEPTH_KEY) !== 'number') writeStored(SEEN_DEPTH_KEY, from)
  }, [from])

  useEffect(() => {
    const element = host.current
    if (!element) return
    let gone = false
    let mounted: MountedDive | null = null
    keepPicture.current = () => {
      const image = visiting.current ? null : mounted?.snapshot(PICTURE_WIDTH)
      if (!image) return
      writeStored(PICTURE_KEY, image)
      setPicture(image)
    }
    import('../dive').then(
      ({ mountDive }) => {
        if (gone) return
        let worked = false
        const events = {
          onReady: () => {
            worked = true
            keepPicture.current()
          },
          onDepth,
          onArrive: (arrived: number) => {
            writeStored(SEEN_DEPTH_KEY, arrived)
            keepPicture.current()
            onArrive(arrived)
          },
          onPass,
          onCompany,
          onFailure: () => {
            onPass(null)
            onCompany([])
            setScene(null)
            setPlain(true)
            if (worked) setLosses((count) => count + 1)
          },
        }
        const first = wanted.current
        mounted = mountDive(element, sentTo.current, events, JSON.parse(first) as BoatLook)
        worn.current = { scene: mounted, lookKey: first }
        setScene(mounted)
      },
      () => {
        if (!gone) setPlain(true)
      },
    )
    return () => {
      gone = true
      mounted?.dispose()
    }
    // Counting a return builds the scene again.
  }, [returns, onDepth, onArrive, onPass, onCompany])

  useEffect(() => {
    if (losses === returns || returns === MOST_RETURNS) return
    const comeBack = () => {
      if (document.visibilityState !== 'visible') return
      setPlain(false)
      setReturns(losses)
    }
    const timer = window.setTimeout(comeBack, RETURN_MS)
    document.addEventListener('visibilitychange', comeBack)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', comeBack)
    }
  }, [losses, returns])

  useEffect(() => scene?.setPasser(passer), [scene, passer])

  useEffect(() => scene?.setCompany(JSON.parse(companyKey) as Company), [scene, companyKey])

  useEffect(() => {
    scene?.setStation(JSON.parse(stationKey) as BookStation | null)
  }, [scene, stationKey])

  useEffect(() => {
    scene?.setActive(active)
    if (!scene || !active) return
    if (visit !== null && visit !== depth) {
      if (visit !== sentTo.current) scene.placeAt(visit)
      visiting.current = true
      sentTo.current = visit
      return
    }
    if (depth > sentTo.current && !visiting.current) {
      scene.sailTo(depth)
    } else {
      if (depth !== sentTo.current) scene.placeAt(depth)
      writeStored(SEEN_DEPTH_KEY, depth)
    }
    visiting.current = false
    sentTo.current = depth
  }, [scene, active, depth, visit])

  useEffect(() => {
    wanted.current = lookKey
    if (!scene || (worn.current?.scene === scene && worn.current.lookKey === lookKey)) return
    worn.current = { scene, lookKey }
    void scene.setLook(JSON.parse(lookKey) as BoatLook)
  }, [scene, lookKey])

  useEffect(() => {
    scene?.setFocus(JSON.parse(focusKey) as BoatFocus | null)
  }, [scene, focusKey])

  // The next visit, and the way down in History, show a picture of the boat as it is now.
  useEffect(() => {
    if (!scene || !active || focusKey !== 'null' || pictured.current === lookKey) return
    const timers = PICTURE_DELAYS_MS.map((delay, index) =>
      window.setTimeout(() => {
        if (index === PICTURE_DELAYS_MS.length - 1) pictured.current = lookKey
        keepPicture.current()
      }, delay),
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [scene, active, focusKey, lookKey])

  useEffect(() => {
    if (!plain || !active) return
    const deeper = firstDepth(depth) < depth
    writeStored(SEEN_DEPTH_KEY, depth)
    onDepth(depth)
    if (deeper) onArrive(depth)
  }, [plain, active, depth, onDepth, onArrive])

  return (
    <div
      className="dive-scene"
      aria-hidden="true"
      style={{ backgroundImage: waterColours(visit ?? depth) }}
    >
      {picture && <img className="dive-picture" src={picture} alt="" />}
      <div className="dive-canvas" ref={host} />
      {plain && station && focus?.on === 'station' && (
        <div className="plain-station">
          <StationPicture book={station} />
        </div>
      )}
    </div>
  )
}
