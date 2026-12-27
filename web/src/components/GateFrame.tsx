import type { ReactNode } from 'react'

import { copyFor } from '../i18n'
import type { Language } from '../types'
import { LanguageSwitch } from './LanguageSwitch'

interface GateFrameProps {
  title: string
  language: Language
  onLanguageChange: (language: Language) => void
  children: ReactNode
}

/** What somebody sees who is not signed in: one short thing to do on a quiet page. */
export function GateFrame({ title, language, onLanguageChange, children }: GateFrameProps) {
  return (
    <main className="gate">
      <LanguageSwitch
        language={language}
        label={copyFor(language).common.language}
        onChange={onLanguageChange}
      />
      <div className="gate-box">
        <img src="/icon-192.png" alt="" width="96" height="96" />
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  )
}
