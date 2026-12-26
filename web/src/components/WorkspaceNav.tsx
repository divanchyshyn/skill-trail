import type { MouseEvent } from 'react'

import { menuLabel, menuPages, pageHash, type GrownUpPage, type MenuPage } from '../workspacePages'
import type { Copy } from '../i18n'

function NavIcon({ page }: { page: MenuPage }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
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

interface WorkspaceNavProps {
  page: GrownUpPage
  copy: Copy
  onNavigate: (page: GrownUpPage) => void
}

export function WorkspaceNav({ page, copy, onNavigate }: WorkspaceNavProps) {
  function follow(event: MouseEvent<HTMLAnchorElement>, next: MenuPage) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(next)
  }

  const open: MenuPage = page === 'notebook' ? 'history' : page

  return (
    <nav className="area-menu" aria-label={copy.workspace.navLabel}>
      <ul>
        {menuPages.map((item) => (
          <li key={item}>
            <a
              href={pageHash(item)}
              aria-current={open === item ? 'page' : undefined}
              onClick={(event) => follow(event, item)}
            >
              <NavIcon page={item} />
              <span>{menuLabel(item, copy)}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
