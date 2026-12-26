import { useLayoutEffect, useRef } from 'react'

import { waterColour } from '../dive/waterColour'
import { formatNumber } from '../format'
import type { Language } from '../types'
import './discoveries.css'
import type { Find } from './finds'
import { findsAbove } from './logic'
import { photoOf } from './photos'
import { findTexts } from './texts'

interface LogbookProps {
  depth: number
  language: Language
  shown: ReadonlySet<string>
  onOpen: (find: Find) => void
}

/** As dark as the water on the history page, where the same way down is drawn. */
const water = (metres: number) => waterColour(Math.max(14, metres), 0.42)

/**
 * Everything passed so far, in pictures. The way down is the history page's: the
 * surface above and the boat below. It opens at the boat and scrolls up.
 */
export function Logbook({ depth, language, shown, onOpen }: LogbookProps) {
  const texts = findTexts(language)
  const list = useRef<HTMLDivElement>(null)
  const finds = findsAbove(depth)

  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [])

  return (
    <div className="find-log" ref={list}>
      <p className="find-log-surface" style={{ background: water(0) }}>
        <span>0 m</span> {texts.surface}
      </p>
      {finds.length === 0 && <p className="find-log-empty">{texts.nothingYet}</p>}
      <ol>
        {finds.map((find, index) => (
          <li
            key={find.id}
            style={{
              background: `linear-gradient(${water(finds[index - 1]?.depth ?? 0)}, ${water(find.depth)})`,
            }}
          >
            <button type="button" onClick={() => onOpen(find)}>
              <span className="find-log-depth">{formatNumber(find.depth, language)} m</span>
              <img
                src={photoOf(find.id)}
                alt=""
                loading="lazy"
                decoding="async"
                style={{ objectPosition: find.photo.focus }}
              />
              <span className="find-log-name">
                {find.name[language]}
                {!shown.has(find.id) && <em>{texts.notSeen}</em>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
