import type { Copy } from './i18n'

/** The reader's screens, and the pages behind the small button for grown-ups. */
export const menuPages = ['history', 'books', 'progress', 'settings'] as const

export type MenuPage = (typeof menuPages)[number]
/** Pages that open from one in the menu, and have no place of their own there. */
const parents = {
  notebook: 'history',
  account: 'settings',
  admin: 'settings',
} as const satisfies Record<string, MenuPage>
type InnerPage = keyof typeof parents
export type GrownUpPage = MenuPage | InnerPage
const readerPages = ['dive', 'read', 'new-book', 'workshop', 'station', 'logbook'] as const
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

/** The page in the menu that this one belongs to. */
export function menuPageOf(page: GrownUpPage): MenuPage {
  return page in parents ? parents[page as InnerPage] : (page as MenuPage)
}

export function isGrownUpPage(page: AppPage): page is GrownUpPage {
  return !readerPages.includes(page as ReaderPage)
}

/** Null for an address inside the page, such as #main. Anything unknown is the dive. */
export function pageFromHash(hash: string): AppPage | null {
  if (hash !== '' && !hash.startsWith('#/')) return null
  const candidate = hash.slice(2).split(/[?/]/, 1)[0]
  const pages: AppPage[] = [...readerPages, ...menuPages, ...(Object.keys(parents) as InnerPage[])]
  return pages.find((page) => page === candidate) ?? 'dive'
}

export function pageHash(page: AppPage): string {
  return page === 'dive' ? '#/' : `#/${page}`
}
