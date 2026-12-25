import { useRef, type MouseEvent, type ReactNode } from 'react'

import type { Copy } from '../i18n'
import type { Language } from '../types'
import { LanguageSwitch } from './LanguageSwitch'

interface AppFrameProps {
  copy: Copy
  language: Language
  languagePending: boolean
  onLanguageChange: (language: Language) => void
  /** Back to the dive. */
  onBack: () => void
  onSignOut: () => void
  signingOut: boolean
  logoutError: boolean
  children: ReactNode
}

export function AppFrame({
  copy,
  language,
  languagePending,
  onLanguageChange,
  onBack,
  onSignOut,
  signingOut,
  logoutError,
  children,
}: AppFrameProps) {
  const mainRef = useRef<HTMLElement>(null)

  function skipToMain(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    mainRef.current?.focus()
    mainRef.current?.scrollIntoView?.()
  }

  return (
    <div className="app-shell workspace-shell">
      <a className="skip-link" href="#main" onClick={skipToMain}>
        {copy.common.skipToContent}
      </a>
      <header className="topbar">
        <button className="button button-secondary button-small" type="button" onClick={onBack}>
          <span aria-hidden="true">←&nbsp;</span>
          {copy.dive.backToDive}
        </button>
        <div className="topbar-actions">
          <LanguageSwitch
            language={language}
            label={copy.common.language}
            onChange={onLanguageChange}
            disabled={languagePending}
          />
          <button
            className="text-button"
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
          >
            {signingOut ? copy.common.loading : copy.common.signOut}
          </button>
        </div>
      </header>
      {logoutError && (
        <p className="shell-alert" role="alert">
          {copy.common.logoutFailed}
        </p>
      )}
      <main id="main" className="page" ref={mainRef} tabIndex={-1}>
        {children}
      </main>
    </div>
  )
}
