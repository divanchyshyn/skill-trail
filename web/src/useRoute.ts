import { useCallback, useEffect, useState } from 'react'

import { pageFromHash, pageHash, type AppPage } from './workspacePages'

/** Marks the reading screen's place in the browser history, so leaving it can step back. */
const OPENED_HERE = { openedHere: true }

/**
 * Which screen is open, kept in step with the address. The reading screen is
 * open exactly while the clock runs: starting opens it, and the phone's back
 * button leaves it, which `onLeaveReading` turns into a pause.
 */
export function useRoute(
  clockRuns: boolean,
  onLeaveReading: () => void,
): [AppPage, (page: AppPage) => void] {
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
    const onReading = window.location.hash === pageHash('read')
    if (clockRuns && !onReading) {
      window.history.pushState(OPENED_HERE, '', pageHash('read'))
    } else if (!clockRuns && onReading) {
      const state = window.history.state as typeof OPENED_HERE | null
      if (state?.openedHere) window.history.back()
      else window.history.replaceState(null, '', pageHash('dive'))
    }
  }, [clockRuns])

  const navigate = useCallback((next: AppPage) => {
    if (window.location.hash !== pageHash(next)) {
      window.history.pushState(null, '', pageHash(next))
    }
    setRoute(next)
  }, [])

  return [page, navigate]
}
