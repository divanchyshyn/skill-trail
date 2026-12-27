import type {
  AccountAction,
  AdminDoor,
  AdminOverview,
  Book,
  Contact,
  Edition,
  Language,
  NewReading,
  OpenedLink,
  Progress,
  Reading,
  Session,
  Submarine,
} from './types'

/** A request that hangs counts as failed, so it can be tried again. */
const TIMEOUT_MS = 20_000

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

let sessionEnded: (() => void) | undefined

/** Calls this when the server no longer accepts the session. The answer stops that again. */
export function onSessionEnded(listener: () => void): () => void {
  // A function of its own for each session, to tell them apart.
  sessionEnded = () => listener()
  return () => {
    sessionEnded = undefined
  }
}

async function responseError(response: Response): Promise<ApiError> {
  let code = 'request_failed'
  let message = 'The request failed.'
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } }
    if (body.error?.code) code = body.error.code
    if (body.error?.message) message = body.error.message
  } catch {
    // A proxy or network failure may not return JSON. Keep the generic message.
  }
  return new ApiError(response.status, code, message)
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const asked = sessionEnded
  const response = await fetch(path, { ...init, credentials: 'same-origin' })
  if (response.ok) return response
  // A late answer must not end the session of somebody who has signed in again since.
  if (response.status === 401 && asked === sessionEnded) sessionEnded?.()
  throw await responseError(response)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await send(path, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
    headers,
  })
  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const api = {
  session: () => request<Session>('/api/auth/session'),
  login: (email: string, password: string) =>
    request<Session>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  contact: () => request<Contact>('/api/contact'),
  forgotPassword: (email: string) => post<void>('/api/auth/forgot-password', { email }),
  /** Shows what a link is for, and does not use it up. */
  openLink: (token: string) => post<OpenedLink>('/api/links/open', { token }),
  join: (token: string, password: string, language: Language) =>
    post<Session>('/api/links/join', { token, password, language }),
  setForgottenPassword: (token: string, password: string) =>
    post<void>('/api/links/password', { token, password }),
  confirmEmail: (token: string) => post<Session>('/api/links/email', { token }),
  changePassword: (password: string, newPassword: string) =>
    request<void>('/api/account/password', {
      method: 'PUT',
      body: JSON.stringify({ password, newPassword }),
    }),
  askForNewEmail: (email: string, password: string) =>
    post<void>('/api/account/email', { email, password }),
  signOutOthers: () => post<{ signedOut: number }>('/api/account/sign-out-others'),
  deleteAccount: (password: string) => post<void>('/api/account/delete', { password }),
  adminDoor: () => request<AdminDoor>('/api/admin'),
  /** Makes a new key for the authenticator app. */
  setUpAuthenticator: (password: string) =>
    post<{ secret: string; link: string }>('/api/admin/authenticator', { password }),
  openAdmin: (password: string, code: string) =>
    post<AdminDoor>('/api/admin/open', { password, code }),
  closeAdmin: () => post<void>('/api/admin/close'),
  adminOverview: () => request<AdminOverview>('/api/admin/overview'),
  invite: (email: string, language: Language) =>
    post<void>('/api/admin/invitations', { email, language }),
  cancelInvitation: (email: string) => post<void>('/api/admin/invitations/cancel', { email }),
  changeAccount: (id: number, action: AccountAction) =>
    post<void>(`/api/admin/accounts/${id}/${action}`),
  setLanguage: (language: Language) =>
    request<Session>('/api/settings/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }),
  books: () => request<Book[]>('/api/books'),
  addBook: (title: string) =>
    request<Book>('/api/books', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  /** The same `requestId` on every attempt makes it safe to send a reading again. */
  addReading: (reading: NewReading & { requestId: string }) =>
    request<Reading>('/api/readings', {
      method: 'POST',
      body: JSON.stringify(reading),
    }),
  updateReading: (id: number, reading: NewReading) =>
    request<Reading>(`/api/readings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(reading),
    }),
  deleteReading: (id: number) =>
    request<void>(`/api/readings/${id}`, {
      method: 'DELETE',
    }),
  renameBook: (id: number, title: string) =>
    request<Book>(`/api/books/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  finishBook: (id: number, finishedOn: string) =>
    request<Book>(`/api/books/${id}/finish`, {
      method: 'PUT',
      body: JSON.stringify({ finishedOn }),
    }),
  clearBookFinish: (id: number) =>
    request<Book>(`/api/books/${id}/finish`, {
      method: 'DELETE',
    }),
  /** The title goes to the National Library, and nothing else does. */
  findCovers: async (title: string) =>
    (
      await request<{ editions: Edition[] }>('/api/covers/search', {
        method: 'POST',
        body: JSON.stringify({ title }),
      })
    ).editions,
  chooseCover: (id: number, { picture, pages }: Edition) =>
    request<Book>(`/api/books/${id}/cover`, {
      method: 'PUT',
      body: JSON.stringify({ picture, pages }),
    }),
  removeCover: (id: number) => request<Book>(`/api/books/${id}/cover`, { method: 'DELETE' }),
  /** No time limit: with many covers this can take a while. */
  downloadExport: async (): Promise<Blob> => (await send('/api/export', {})).blob(),
  progress: () => request<Progress>('/api/progress'),
  /** Safe to send again: a part that is already mounted uses up nothing. */
  choosePart: (part: string) =>
    request<Submarine>('/api/submarine/parts', {
      method: 'POST',
      body: JSON.stringify({ part }),
    }),
  nameSubmarine: (name: string | null) =>
    request<Submarine>('/api/submarine/name', {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
}
