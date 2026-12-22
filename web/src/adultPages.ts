export const adultPages = ['record', 'progress', 'history', 'books', 'settings'] as const

export type AdultPage = (typeof adultPages)[number]

export function adultPageFromHash(hash: string): AdultPage | null {
  if (!hash.startsWith('#/')) return null
  const candidate = hash.slice(2).split(/[?/]/, 1)[0]
  return adultPages.find((page) => page === candidate) ?? 'record'
}

export function adultPageHash(page: AdultPage): string {
  return `#/${page}`
}
