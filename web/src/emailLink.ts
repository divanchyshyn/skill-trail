/** Where the privacy page is. Every email leads there too. */
export const PRIVACY_ADDRESS = '#/privacy'

/** The pages that a link in an email leads to. The server makes these addresses. */
const pages = ['join', 'new-password', 'new-email'] as const

export interface EmailLink {
  page: (typeof pages)[number]
  /** The secret that makes it work, once. */
  token: string
}

/** Null when the address is not one from an email. */
export function emailLinkFrom(hash: string): EmailLink | null {
  const [start, name, token, ...rest] = hash.split('/')
  const page = pages.find((candidate) => candidate === name)
  return start === '#' && page && token && rest.length === 0 ? { page, token } : null
}

/** After a link has been used, its secret has no business in the address or the history. */
export function leaveLinkAddress() {
  window.history.replaceState(null, '', '#/')
}
