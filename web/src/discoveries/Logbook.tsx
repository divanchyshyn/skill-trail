import { useState } from 'react'

import { AppFrame } from '../components/AppFrame'
import { PICTURE_KEY } from '../components/DiveScene'
import { StationPicture } from '../components/StationPicture'
import { readStored } from '../device'
import { waterColour } from '../dive/waterColour'
import { formatNumber } from '../format'
import type { Copy } from '../i18n'
import type { Station } from '../stations'
import type { Language } from '../types'
import './discoveries.css'
import { FindScreen } from './FindScreen'
import type { Find } from './finds'
import { findsAbove } from './logic'
import { photoOf } from './photos'
import { findTexts } from './texts'

interface LogbookProps {
  copy: Copy
  language: Language
  depth: number
  /** From the surface down. */
  stations: Station[]
  shown: ReadonlySet<string>
  onShown: (find: Find) => void
  onVisit: (station: Station) => void
  onBack: () => void
}

/** As dark as the water on the history page, where the same way down is drawn. */
const water = (metres: number) => waterColour(Math.max(14, metres), 0.42)

/**
 * Everything passed so far, in pictures: finds, and the stations of finished books. The way down is the history page's: the
 * surface above and the boat below. It opens at the boat and scrolls up.
 */
export function Logbook({
  copy,
  language,
  depth,
  stations,
  shown,
  onShown,
  onVisit,
  onBack,
}: LogbookProps) {
  const [open, setOpen] = useState<Find | null>(null)
  const texts = findTexts(language)
  const marks = [
    ...findsAbove(depth).map((find) => ({ key: find.id, depth: find.depth, find })),
    ...stations.map((station) => ({
      key: `station-${station.book.id}`,
      depth: station.depth,
      station,
    })),
  ].sort((above, below) => above.depth - below.depth)
  const deepest = marks.at(-1)?.depth ?? 0
  const picture = readStored(PICTURE_KEY)

  const findRow = (find: Find) => (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => {
        setOpen(find)
        onShown(find)
      }}
    >
      <span className="find-log-depth">{formatNumber(find.depth, language)} m</span>{' '}
      <img
        src={photoOf(find.id)}
        alt=""
        loading="lazy"
        decoding="async"
        style={{ objectPosition: find.photo.focus }}
      />
      <span className="find-log-name">
        {find.name[language]} {!shown.has(find.id) && <em>{texts.notSeen}</em>}
      </span>
    </button>
  )

  const stationRow = (station: Station) => (
    <button type="button" className="station-row" onClick={() => onVisit(station)}>
      <span className="find-log-depth">{formatNumber(station.depth, language)} m</span>{' '}
      <StationPicture book={station.book} />{' '}
      <span className="station-name">
        <small>{copy.stations.station}</small> {station.book.title}
      </span>
    </button>
  )

  return (
    <AppFrame
      copy={copy}
      title={texts.logbook}
      titleId="workspace-logbook-title"
      backLabel={copy.dive.backToDive}
      onBack={onBack}
    >
      <div className="way-down find-log">
        <p className="way-down-surface" style={{ background: water(0) }}>
          0 m
        </p>
        {marks.length === 0 && (
          <p className="find-log-empty" style={{ background: water(0) }}>
            {texts.nothingYet}
          </p>
        )}
        <ol>
          {marks.map((mark, index) => (
            <li
              key={mark.key}
              style={{
                background: `linear-gradient(${water(marks[index - 1]?.depth ?? 0)}, ${water(mark.depth)})`,
              }}
            >
              {'find' in mark ? findRow(mark.find) : stationRow(mark.station)}
            </li>
          ))}
        </ol>
        <div
          className="way-down-boat"
          style={{ background: `linear-gradient(${water(deepest)}, ${water(depth)})` }}
        >
          {typeof picture === 'string' && picture.startsWith('data:image/') && (
            <img src={picture} alt="" />
          )}
        </div>
      </div>
      {open && <FindScreen find={open} language={language} again onClose={() => setOpen(null)} />}
    </AppFrame>
  )
}
