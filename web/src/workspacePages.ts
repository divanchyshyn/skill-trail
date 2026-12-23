export const workspacePages = ['record', 'progress', 'history', 'books', 'settings'] as const

export type WorkspacePage = (typeof workspacePages)[number]

export function workspacePageFromHash(hash: string): WorkspacePage | null {
  if (!hash.startsWith('#/')) return null
  const candidate = hash.slice(2).split(/[?/]/, 1)[0]
  return workspacePages.find((page) => page === candidate) ?? 'record'
}

export function workspacePageHash(page: WorkspacePage): string {
  return `#/${page}`
}
