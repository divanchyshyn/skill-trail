import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { formatNumber } from '../format'
import type { Language } from '../types'
import './discoveries.css'
import type { Find } from './finds'
import { photoOf } from './photos'
import { ReadAloudButton } from './ReadAloudButton'
import { findTexts } from './texts'

/** A find comes up by itself where Start was. A tap this soon was meant for something else. */
export const SLIP_MS = 1_000

interface FindScreenProps {
  find: Find
  language: Language
  /** Opened from the logbook, so it is not news and closing goes back. */
  again?: boolean
  onClose: () => void
}

/**
 * What the submarine's camera sees: the picture, its name and a few true sentences.
 * Escape and the phone's back button close it too.
 */
export function FindScreen({ find, language, again = false, onClose }: FindScreenProps) {
  const texts = findTexts(language)
  const dialog = useRef<HTMLDialogElement>(null)
  const [awake, setAwake] = useState(again)
  const { credit, licence, focus } = find.photo

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => setAwake(true), SLIP_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <dialog
      ref={dialog}
      className="find-screen"
      aria-labelledby="find-title"
      onClose={() => {
        // The event comes a moment late, and the screen may be open again by then.
        if (!dialog.current?.open) onClose()
      }}
    >
      <figure className="find-photo">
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
        <h2 id="find-title" tabIndex={-1} autoFocus>
          {find.name[language]}
        </h2>
        <p>{find.fact[language]}</p>
        <div className="find-buttons">
          <ReadAloudButton
            text={`${find.name[language]}. ${find.fact[language]}`}
            language={language}
            texts={texts}
          />
          <button
            type="button"
            className="main-button"
            aria-disabled={!awake}
            onClick={() => {
              if (awake) onClose()
            }}
          >
            {again ? texts.back : texts.next}
          </button>
        </div>
      </div>
    </dialog>
  )
}
