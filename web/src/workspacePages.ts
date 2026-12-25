/** The reader's two screens, and the pages behind the small button for grown-ups. */
export const menuPages = ['history', 'books', 'progress', 'settings'] as const

export type MenuPage = (typeof menuPages)[number]
/** The notebook opens from History and has no place of its own in the menu. */
export type GrownUpPage = MenuPage | 'notebook'
export type AppPage = 'dive' | 'read' | GrownUpPage

export function isGrownUpPage(page: AppPage): page is GrownUpPage {
  return page !== 'dive' && page !== 'read'
}

/** Null for an address inside the page, such as #main. Anything unknown is the dive. */
export function pageFromHash(hash: string): AppPage | null {
  if (hash !== '' && !hash.startsWith('#/')) return null
  const candidate = hash.slice(2).split(/[?/]/, 1)[0]
  if (candidate === 'read' || candidate === 'notebook') return candidate
  return menuPages.find((page) => page === candidate) ?? 'dive'
}

export function pageHash(page: AppPage): string {
  return page === 'dive' ? '#/' : `#/${page}`
}
