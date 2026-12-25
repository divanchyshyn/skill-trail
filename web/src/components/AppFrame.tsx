import { useRef, type MouseEvent, type ReactNode } from 'react'

import type { Copy } from '../i18n'

interface AppFrameProps {
  copy: Copy
  /** Back to the dive. */
  onBack: () => void
  children: ReactNode
}

export function AppFrame({ copy, onBack, children }: AppFrameProps) {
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
      </header>
      <main id="main" className="page" ref={mainRef} tabIndex={-1}>
        {children}
      </main>
    </div>
  )
}
