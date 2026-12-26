import { useEffect, useRef } from 'react'

import { formatNumber } from '../format'
import type { Language } from '../types'
import './discoveries.css'
import type { Find } from './finds'
import { photoOf } from './photos'
import { ReadAloudButton } from './ReadAloudButton'
import { findTexts } from './texts'

interface FindScreenProps {
  find: Find
  language: Language
  /** Opened from the logbook, so it is not news and closing goes back. */
  again?: boolean
  /** While the look is being chosen. */
  layout?: 'a' | 'b'
  onClose: () => void
}

/** What the submarine's camera sees: the picture, its name and one true sentence. */
export function FindScreen({ find, language, again = false, layout = 'a', onClose }: FindScreenProps) {
  const texts = findTexts(language)
  const title = useRef<HTMLHeadingElement>(null)
  const { credit, licence, focus } = find.photo

  useEffect(() => title.current?.focus(), [find])

  useEffect(() => {
    const leave = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [onClose])

  return (
    <main className="find-screen" data-layout={layout}>
      <figure className="find-photo" key={find.id}>
        <img src={photoOf(find.id)} alt="" style={{ objectPosition: focus }} />
        <figcaption>
          {texts.photo}: {credit}
          {licence && (
            <>
              {' '}
              <span>/ {licence}</span>
            </>
          )}
        </figcaption>
      </figure>

      <p className="find-depth">
        <span>{again ? texts.find : texts.newFind}</span>
        <strong>
          {formatNumber(find.depth, language)} <small>m</small>
        </strong>
      </p>

      <div className="find-words">
        <h1 ref={title} tabIndex={-1}>
          {find.name[language]}
        </h1>
        <p>{find.fact[language]}</p>
        <div className="find-buttons">
          <ReadAloudButton
            key={find.id}
            text={`${find.name[language]}. ${find.fact[language]}`}
            language={language}
            texts={texts}
          />
          <button type="button" className="main-button" onClick={onClose}>
            {again ? texts.back : texts.next}
          </button>
        </div>
      </div>
    </main>
  )
}
