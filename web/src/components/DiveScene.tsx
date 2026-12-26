import { useEffect, useRef, useState } from 'react'

import { readStored, writeStored } from '../device'
import type { MountedDive, Passer } from '../dive'
import { waterColour } from '../dive/waterColour'

/** The depth the reader last saw on this device. Pages logged since then play as a descent. */
export const SEEN_DEPTH_KEY = 'seen-depth'
/** The last picture of the dive. It shows at once while the 3D scene is built, and in its place. */
export const PICTURE_KEY = 'picture'

const PICTURE_WIDTH = 480
/** A phone may take the graphics away from a page in the background. How often to ask for them back. */
const MOST_RETURNS = 3
const RETURN_MS = 1_500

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
  /** False while another screen covers the picture. */
  active: boolean
  /** The depth to show in words, for every metre of a descent. */
  onDepth: (depth: number) => void
  /** The boat has come down to this depth, and the reader has seen it. */
  onArrive: (depth: number) => void
  /** Who swims by from time to time, or nobody. */
  passer: Passer | null
  onPass: (id: string | null) => void
}

/**
 * The submarine at the current depth. The 3D code is downloaded only here, and
 * everything around it works without it.
 */
export function DiveScene({ depth, active, onDepth, onArrive, passer, onPass }: DiveSceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const [from] = useState(() => firstDepth(depth))
  const [picture, setPicture] = useState(() => {
    const stored = readStored(PICTURE_KEY)
    return typeof stored === 'string' && stored.startsWith('data:image/') ? stored : null
  })
  const [scene, setScene] = useState<MountedDive | null>(null)
  const [plain, setPlain] = useState(false)
  /** How many times the 3D scene was lost after it had worked. */
  const [losses, setLosses] = useState(0)
  const [returns, setReturns] = useState(0)
  const sentTo = useRef(from)

  useEffect(() => {
    const element = host.current
    if (!element) return
    let gone = false
    let mounted: MountedDive | null = null
    const keepPicture = () => {
      const image = mounted?.snapshot(PICTURE_WIDTH)
      if (!image) return
      writeStored(PICTURE_KEY, image)
      setPicture(image)
    }
    import('../dive').then(
      ({ mountDive }) => {
        if (gone) return
        let worked = false
        mounted = mountDive(element, sentTo.current, {
          onReady: () => {
            worked = true
            keepPicture()
          },
          onDepth,
          onArrive: (arrived) => {
            writeStored(SEEN_DEPTH_KEY, arrived)
            keepPicture()
            onArrive(arrived)
          },
          onPass,
          onFailure: () => {
            onPass(null)
            setScene(null)
            setPlain(true)
            if (worked) setLosses((count) => count + 1)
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
    // Counting a return builds the scene again.
  }, [returns, onDepth, onArrive, onPass])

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
    const deeper = firstDepth(depth) < depth
    writeStored(SEEN_DEPTH_KEY, depth)
    onDepth(depth)
    if (deeper) onArrive(depth)
  }, [plain, active, depth, onDepth, onArrive])

  return (
    <div className="dive-scene" aria-hidden="true" style={{ backgroundImage: waterColours(depth) }}>
      {picture && <img className="dive-picture" src={picture} alt="" />}
      <div className="dive-canvas" ref={host} />
    </div>
  )
}
