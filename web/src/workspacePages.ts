/** The reader's two screens, and the pages behind the small button for grown-ups. */
export const grownUpPages = ['history', 'books', 'progress', 'settings'] as const

export type GrownUpPage = (typeof grownUpPages)[number]
export type AppPage = 'dive' | 'read' | GrownUpPage

export function isGrownUpPage(page: AppPage): page is GrownUpPage {
  return page !== 'dive' && page !== 'read'
}

/** Null for an address inside the page, such as #main. Anything unknown is the dive. */
export function pageFromHash(hash: string): AppPage | null {
  if (hash !== '' && !hash.startsWith('#/')) return null
  const candidate = hash.slice(2).split(/[?/]/, 1)[0]
  if (candidate === 'read') return 'read'
  return grownUpPages.find((page) => page === candidate) ?? 'dive'
}

export function pageHash(page: AppPage): string {
  return page === 'dive' ? '#/' : `#/${page}`
}
