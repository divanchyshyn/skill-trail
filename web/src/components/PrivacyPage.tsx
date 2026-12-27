import { useEffect, useState } from 'react'

import { api } from '../api'
import { privacyText } from '../privacy'
import type { Contact, Language } from '../types'
import { GateFrame } from './GateFrame'

interface PrivacyPageProps {
  /** The one to begin with. */
  language: Language
  onClose: () => void
}

/** What is stored about somebody, for everybody to read, signed in or not. */
export function PrivacyPage({ language: first, onClose }: PrivacyPageProps) {
  const [language, setLanguage] = useState(first)
  const [contact, setContact] = useState<Contact>({ name: null, email: null })
  const text = privacyText(language, contact)

  useEffect(() => {
    // Without an answer the page says it in general words.
    api.contact().then(setContact, () => undefined)
  }, [])

  useEffect(() => {
    // Returns a promise in new browsers, which an effect must not do.
    void window.scrollTo(0, 0)
  }, [])

  return (
    <GateFrame title={text.title} language={language} onLanguageChange={setLanguage} wide>
      <p>{text.intro}</p>
      {text.sections.map(({ title, items }) => (
        <section key={title}>
          <h2>{title}</h2>
          {items.length === 1 ? (
            <p>{items[0]}</p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <button className="main-button" type="button" onClick={onClose}>
        {text.back}
      </button>
    </GateFrame>
  )
}
