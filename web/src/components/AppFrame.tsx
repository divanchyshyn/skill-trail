import { useRef, type MouseEvent, type ReactNode } from 'react'

import type { Copy } from '../i18n'

interface AppFrameProps {
  copy: Copy
  title: string
  /** The heading takes the focus when the page opens, and is found by this id. */
  titleId: string
  /** Where the arrow leads, in words. */
  backLabel: string
  onBack: () => void
  /** One button beside the title. */
  action?: ReactNode
  /** Messages about the connection, kept in view with the title. */
  notices?: ReactNode
  menu?: ReactNode
  children: ReactNode
}

/** The title above, the menu below if there is one, and one page between them. */
export function AppFrame({
  copy,
  title,
  titleId,
  backLabel,
  onBack,
  action,
  notices,
  menu,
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
    <div className="area">
      <a className="skip-link" href="#main" onClick={skipToMain}>
        {copy.common.skipToContent}
      </a>
      <header className="area-top">
        <div className="area-bar">
          <button type="button" className="back-button" aria-label={backLabel} onClick={onBack}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <h1 id={titleId} tabIndex={-1}>
            {title}
          </h1>
          {action}
        </div>
        {notices}
      </header>
      <main id="main" className="area-main" ref={mainRef} tabIndex={-1}>
        {children}
      </main>
      {menu}
    </div>
  )
}
