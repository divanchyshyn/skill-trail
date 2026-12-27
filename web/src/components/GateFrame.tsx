import { useEffect, useRef, type ReactNode } from 'react'

import { copyFor } from '../i18n'
import type { Language } from '../types'
import { LanguageSwitch } from './LanguageSwitch'

interface GateFrameProps {
  title: string
  language: Language
  onLanguageChange: (language: Language) => void
  /** For a page to read. */
  wide?: boolean
  children: ReactNode
}

/** What somebody sees who is not signed in: one short thing to do on a quiet page. */
export function GateFrame({
  title,
  language,
  onLanguageChange,
  wide = false,
  children,
}: GateFrameProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef({ title, language })

  // What was under the finger is gone when the page changes, so start from its heading.
  useEffect(() => {
    const before = shown.current
    shown.current = { title, language }
    if (before.title !== title && before.language === language) heading.current?.focus()
  }, [title, language])

  return (
    <main className="gate" lang={language}>
      <LanguageSwitch
        language={language}
        label={copyFor(language).common.language}
        onChange={onLanguageChange}
      />
      <div className={wide ? 'gate-box gate-text' : 'gate-box'}>
        <img src="/icon-192.png" alt="" width="96" height="96" />
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
    </main>
  )
}
