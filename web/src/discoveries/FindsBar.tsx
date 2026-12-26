import { formatNumber } from '../format'
import type { Language } from '../types'
import './discoveries.css'
import { findsAbove, SONAR_RANGE, sonarContact } from './logic'
import { photoOf } from './photos'
import { findTexts } from './texts'

interface FindsBarProps {
  /** Where the boat is right now, also on its way down. */
  depth: number
  language: Language
  shown: ReadonlySet<string>
  /** The logbook also has the stations of finished books. */
  hasStations: boolean
  /** True for a moment after a finished page, when a tap is a slip. */
  guarded: boolean
  onLogbook: () => void
}

/** The nearer it is, the clearer it gets, but never clear enough to name. */
const blurAt = (metresBelow: number) => `${(0.09 + (0.12 * metresBelow) / SONAR_RANGE).toFixed(3)}rem`

/** Under the boat: what the sonar sees further down, and the way to everything passed. */
export function FindsBar({ depth, language, shown, hasStations, guarded, onLogbook }: FindsBarProps) {
  const texts = findTexts(language)
  const contact = sonarContact(depth)
  const passed = findsAbove(depth)
  const latest = passed.at(-1)
  const news = passed.some((find) => !shown.has(find.id))

  return (
    <div className="finds-bar">
      {contact && (
        <p className="sonar">
          <span className="sonar-picture" aria-hidden="true">
            <img
              key={contact.find.id}
              src={photoOf(contact.find.id)}
              alt=""
              style={{
                filter: `blur(${blurAt(contact.metresBelow)}) contrast(2.1) brightness(0.85)`,
                objectPosition: contact.find.photo.focus,
              }}
            />
          </span>
          <span>
            <span className="sonar-label">{texts.sonar}</span>{' '}
            <strong>
              {formatNumber(contact.metresBelow, language)} {texts.metresBelow}
            </strong>
          </span>
        </p>
      )}
      {(latest || hasStations) && (
        <button
          type="button"
          className={news ? 'logbook-button logbook-news' : 'logbook-button'}
          aria-disabled={guarded}
          onClick={() => {
            if (!guarded) onLogbook()
          }}
        >
          {latest && (
            <img src={photoOf(latest.id)} alt="" style={{ objectPosition: latest.photo.focus }} />
          )}
          <span>{texts.logbook}</span>{' '}
          {news && <span className="visually-hidden">({texts.notSeen})</span>}
        </button>
      )}
    </div>
  )
}
