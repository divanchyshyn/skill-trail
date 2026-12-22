import type { MouseEvent } from 'react'

import { adultPages, adultPageHash, type AdultPage } from '../adultPages'
import type { Copy } from '../i18n'

const labels: Record<AdultPage, keyof Copy['adult']> = {
  record: 'navRecord',
  progress: 'navProgress',
  history: 'navHistory',
  books: 'navBooks',
  settings: 'navSettings',
}

function NavIcon({ page }: { page: AdultPage }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {page === 'record' && (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {page === 'progress' && (
        <>
          <path d="M4 17l5-5 4 3 7-9" />
          <path d="M15 6h5v5" />
        </>
      )}
      {page === 'history' && (
        <>
          <path d="M4 12a8 8 0 1 0 2-5" />
          <path d="M4 4v4h4" />
          <path d="M12 8v5l3 2" />
        </>
      )}
      {page === 'books' && (
        <>
          <path d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2z" />
          <path d="M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z" />
        </>
      )}
      {page === 'settings' && (
        <>
          <path d="M4 6h16M4 12h16M4 18h16" />
          <circle cx="9" cy="6" r="2" />
          <circle cx="15" cy="12" r="2" />
          <circle cx="8" cy="18" r="2" />
        </>
      )}
    </svg>
  )
}

interface AdultNavProps {
  page: AdultPage
  copy: Copy
  onNavigate: (page: AdultPage) => void
}

export function AdultNav({ page, copy, onNavigate }: AdultNavProps) {
  function follow(event: MouseEvent<HTMLAnchorElement>, next: AdultPage) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(next)
  }

  return (
    <nav className="adult-nav" aria-label={copy.adult.navLabel}>
      <ul className="adult-nav-list">
        {adultPages.map((item) => (
          <li key={item}>
            <a
              className="adult-nav-link"
              href={adultPageHash(item)}
              aria-current={page === item ? 'page' : undefined}
              onClick={(event) => follow(event, item)}
            >
              <NavIcon page={item} />
              <span>{copy.adult[labels[item]]}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
