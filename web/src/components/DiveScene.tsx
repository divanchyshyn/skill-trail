import { useEffect, useRef, useState } from 'react'

import { readStored, writeStored } from '../device'
import type { MountedDive } from '../dive'
import { waterAt } from '../dive/water'

/** The depth the reader last saw on this device. Pages logged since then play as a descent. */
export const SEEN_DEPTH_KEY = 'seen-depth'
/** The last picture of the dive, shown at once while the 3D scene is being built. */
export const PICTURE_KEY = 'picture'

const PICTURE_WIDTH = 480

/** Where a visit starts: at the depth seen last, or at the true one if pages were removed. */
export function firstDepth(depth: number): number {
  const seen = readStored(SEEN_DEPTH_KEY)
  return typeof seen === 'number' && seen >= 0 && seen < depth ? seen : depth
}

/** Plain water in the colours of this depth, for when there is no picture. */
function waterColours(depth: number): string {
  const colour = (metres: number) =>
    `rgb(${waterAt(metres)
      .ambient.map((light) => Math.round(255 * Math.min(1, light) ** (1 / 2.2)))
      .join(' ')})`
  return `linear-gradient(${colour(Math.max(0, depth - 12))}, ${colour(depth + 25)})`
}

interface DiveSceneProps {
  /** Where the boat belongs. */
  depth: number
  /** False while another screen covers the picture. */
  active: boolean
  /** The depth to show in words, for every metre of a descent. */
  onDepth: (depth: number) => void
}

/**
 * The submarine at the current depth. The 3D code is downloaded only here, and
 * everything around it works without it.
 */
export function DiveScene({ depth, active, onDepth }: DiveSceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const [from] = useState(() => firstDepth(depth))
  const [picture] = useState(() => {
    const stored = readStored(PICTURE_KEY)
    return typeof stored === 'string' && stored.startsWith('data:image/') ? stored : null
  })
  const [scene, setScene] = useState<MountedDive | null>(null)
  const [plain, setPlain] = useState(false)
  const sentTo = useRef(from)

  useEffect(() => {
    const element = host.current
    if (!element) return
    let gone = false
    let mounted: MountedDive | null = null
    const keepPicture = () => {
      const image = mounted?.snapshot(PICTURE_WIDTH)
      if (image) writeStored(PICTURE_KEY, image)
    }
    import('../dive').then(
      ({ mountDive }) => {
        if (gone) return
        sentTo.current = from
        mounted = mountDive(element, from, {
          onReady: keepPicture,
          onDepth,
          onArrive: (arrived) => {
            writeStored(SEEN_DEPTH_KEY, arrived)
            keepPicture()
          },
          onFailure: () => {
            setScene(null)
            setPlain(true)
          },
        })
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
  }, [from, onDepth])

  useEffect(() => {
    scene?.setActive(active)
    if (!scene || !active) return
    if (depth > sentTo.current) {
      scene.sailTo(depth)
    } else {
      if (depth < sentTo.current) scene.placeAt(depth)
      writeStored(SEEN_DEPTH_KEY, depth)
    }
    sentTo.current = depth
  }, [scene, active, depth])

  useEffect(() => {
    if (!plain || !active) return
    writeStored(SEEN_DEPTH_KEY, depth)
    onDepth(depth)
  }, [plain, active, depth, onDepth])

  return (
    <div className="dive-scene" aria-hidden="true" style={{ backgroundImage: waterColours(depth) }}>
      {picture && !plain && <img className="dive-picture" src={picture} alt="" />}
      <div className="dive-canvas" ref={host} />
    </div>
  )
}
