import { useCallback, useEffect, useState } from 'react'

import { pageFromHash, pageHash, type AppPage } from './workspacePages'

/** Marks a screen's place in the browser history, so leaving it can step back. */
const OPENED_HERE = { openedHere: true }

/** Takes the address back to where a screen was opened, unless somebody has already left it. */
function stepBack(from: AppPage) {
  if (window.location.hash !== pageHash(from)) return
  const state = window.history.state as typeof OPENED_HERE | null
  if (state?.openedHere) window.history.back()
  else window.history.replaceState(null, '', pageHash('dive'))
}

/**
 * Which screen is open, kept in step with the address. The reading screen is
 * open exactly while the clock runs: starting opens it, and the phone's back
 * button leaves it, which `onLeaveReading` turns into a pause.
 */
export function useRoute(
  clockRuns: boolean,
  onLeaveReading: () => void,
): { page: AppPage; navigate: (page: AppPage) => void; leave: (page: AppPage) => void } {
  const [route, setRoute] = useState<AppPage>(() => pageFromHash(window.location.hash) ?? 'dive')
  const page = clockRuns ? 'read' : route === 'read' ? 'dive' : route

  useEffect(() => {
    const follow = () => {
      const next = pageFromHash(window.location.hash)
      if (!next) return
      if (next !== 'read') onLeaveReading()
      setRoute(next)
    }
    window.addEventListener('hashchange', follow)
    window.addEventListener('popstate', follow)
    return () => {
      window.removeEventListener('hashchange', follow)
      window.removeEventListener('popstate', follow)
    }
  }, [onLeaveReading])

  useEffect(() => {
    if (!clockRuns) stepBack('read')
    else if (window.location.hash !== pageHash('read')) {
      window.history.pushState(OPENED_HERE, '', pageHash('read'))
    }
  }, [clockRuns])

  const navigate = useCallback((next: AppPage) => {
    if (window.location.hash !== pageHash(next)) {
      window.history.pushState(OPENED_HERE, '', pageHash(next))
    }
    setRoute(next)
  }, [])

  const leave = useCallback((from: AppPage) => {
    stepBack(from)
    // Stepping back moves the address a moment later, and `follow` sees it then.
    setRoute((current) => pageFromHash(window.location.hash) ?? current)
  }, [])

  return { page, navigate, leave }
}
