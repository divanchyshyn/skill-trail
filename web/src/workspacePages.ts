import type { Copy } from './i18n'

/** The reader's screens, and the pages behind the small button for grown-ups. */
export const menuPages = ['history', 'books', 'progress', 'settings'] as const

export type MenuPage = (typeof menuPages)[number]
/** The notebook opens from History and has no place of its own in the menu. */
export type GrownUpPage = MenuPage | 'notebook'
const readerPages = ['dive', 'read', 'new-book', 'workshop'] as const
type ReaderPage = (typeof readerPages)[number]
export type AppPage = ReaderPage | GrownUpPage

const labels: Record<MenuPage, keyof Copy['workspace']> = {
  history: 'navHistory',
  books: 'navBooks',
  progress: 'navProgress',
  settings: 'navSettings',
}

/** The name of a page, in the menu and as its heading. */
export function menuLabel(page: MenuPage, copy: Copy): string {
  return copy.workspace[labels[page]]
}

export function isGrownUpPage(page: AppPage): page is GrownUpPage {
  return !readerPages.some((reader) => reader === page)
}

/** Null for an address inside the page, such as #main. Anything unknown is the dive. */
export function pageFromHash(hash: string): AppPage | null {
  if (hash !== '' && !hash.startsWith('#/')) return null
  const candidate = hash.slice(2).split(/[?/]/, 1)[0]
  if (candidate === 'notebook') return candidate
  return [...readerPages, ...menuPages].find((page) => page === candidate) ?? 'dive'
}

export function pageHash(page: AppPage): string {
  return page === 'dive' ? '#/' : `#/${page}`
}
