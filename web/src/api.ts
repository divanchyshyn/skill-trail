import {
  PLAIN_SUBMARINE,
  type Book,
  type Edition,
  type Language,
  type NewReading,
  type Progress,
  type Reading,
  type Session,
  type Submarine,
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

export const api = {
  session: () => request<Session>('/api/auth/session'),
  login: (password: string) =>
    request<Session>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  setLanguage: (language: Language) =>
    request<Session>('/api/settings/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }),
  books: async (): Promise<Book[]> =>
    // After a rollback an open page can meet a server from before there were covers.
    (await request<(Omit<Book, 'cover' | 'pages'> & Partial<Book>)[]>('/api/books')).map(
      (book) => ({ cover: null, pages: null, ...book }),
    ),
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
  progress: async (): Promise<Progress> => ({
    // After a rollback an open page can meet a server from before the Workshop.
    submarine: PLAIN_SUBMARINE,
    ...(await request<Omit<Progress, 'submarine'> & Partial<Progress>>('/api/progress')),
  }),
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
