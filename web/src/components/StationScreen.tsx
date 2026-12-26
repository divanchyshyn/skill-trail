import { useEffect, useState } from 'react'

import { SLIP_MS } from '../discoveries/FindScreen'
import { formatNumber } from '../format'
import type { Copy } from '../i18n'
import type { Station } from '../stations'
import type { Language } from '../types'

interface StationScreenProps {
  copy: Copy
  language: Language
  station: Station
  /** The book was finished just now. Otherwise this is a visit from the logbook. */
  isNew: boolean
  /** Takes the finish back. Rejects when that did not work. */
  onUndo: () => Promise<void>
  onClose: () => void
}

/** Lies over the dive, which shows the station itself. */
export function StationScreen({ copy, language, station, isNew, onUndo, onClose }: StationScreenProps) {
  const text = copy.stations
  /** The button lies where the one before it was, so a second tap this soon is a slip. */
  const [awake, setAwake] = useState(!isNew)
  const [undoing, setUndoing] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setAwake(true), SLIP_MS)
    return () => window.clearTimeout(timer)
  }, [])

  async function undo() {
    if (undoing) return
    setUndoing(true)
    setFailed(false)
    try {
      await onUndo()
    } catch {
      setFailed(true)
      setUndoing(false)
    }
  }

  return (
    <main className="workshop station-screen">
      <h1 id="workspace-station-title" tabIndex={-1}>
        <span className="dive-label">{isNew ? text.newStation : text.station}</span>{' '}
        <span className="station-depth">
          {formatNumber(station.depth, language)} <small>m</small>
        </span>
      </h1>
      <div className="workshop-panel">
        <h2>{station.book.title}</h2>
        {failed && (
          <p className="reader-problem" role="alert">
            {copy.common.failed}
          </p>
        )}
        <button
          type="button"
          className="main-button"
          aria-disabled={!awake}
          onClick={() => {
            if (awake) onClose()
          }}
        >
          {isNew ? text.next : text.back}
        </button>
        {isNew && (
          <button
            type="button"
            className="quiet-button"
            aria-disabled={undoing}
            onClick={() => void undo()}
          >
            {text.undo}
          </button>
        )}
      </div>
    </main>
  )
}
