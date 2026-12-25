import { vi } from 'vitest'

import type { Book, Language, NewReading, Progress, Reading } from '../types'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const failure = (status: number, code: string) => json({ error: { code, message: code } }, status)

type StoredReading = NewReading & { id: number; requestId?: string }

/** A small stand-in for the API. It stores a repeated request id once, like the real one. */
export class FakeServer {
  signedIn = true
  language: Language = 'en'
  books: Book[] = [{ id: 1, title: 'Månebok', finishedOn: null }]
  readings: StoredReading[] = []
  today = '2026-12-21'
  /** `offline` fails before the server is reached, `lost-answer` after it has done its work. */
  trouble: 'offline' | 'lost-answer' | 'refuses-readings' | null = null

  constructor() {
    vi.stubGlobal('fetch', vi.fn(this.answer))
  }

  read(bookId: number, activityDate: string, activeSeconds = 240, pages = 1): void {
    this.store({ bookId, activityDate, pages, activeSeconds })
  }

  private store(reading: Omit<StoredReading, 'id'>): StoredReading {
    const earlier = this.readings.find(
      (item) => reading.requestId !== undefined && item.requestId === reading.requestId,
    )
    if (earlier) return earlier
    const stored = { ...reading, id: this.readings.length + 1 }
    this.readings.push(stored)
    return stored
  }

  private view(reading: StoredReading): Reading {
    const { id, bookId, activityDate, pages, activeSeconds } = reading
    return {
      id,
      bookId,
      bookTitle: this.books.find((book) => book.id === bookId)?.title ?? '',
      activityDate,
      pages,
      activeSeconds,
      secondsPerPage: activeSeconds / pages,
    }
  }

  private progress(): Progress {
    const totalPages = this.readings.reduce((sum, item) => sum + item.pages, 0)
    const totalSeconds = this.readings.reduce((sum, item) => sum + item.activeSeconds, 0)
    return {
      today: this.today,
      summary: {
        totalPages,
        totalSeconds,
        secondsPerPage: totalPages ? totalSeconds / totalPages : null,
        currentStreakDays: 0,
        finishedBooks: this.books.filter((book) => book.finishedOn).length,
      },
      readings: this.readings.map((reading) => this.view(reading)),
    }
  }

  private answer = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (this.trouble === 'offline') throw new TypeError('Failed to fetch')
    const call = `${init?.method ?? 'GET'} ${String(input)}`
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    if (call === 'POST /api/auth/login') {
      if (body.password !== 'the shared password') return failure(401, 'invalid_credentials')
      this.signedIn = true
      return json({ language: this.language })
    }
    if (!this.signedIn) return failure(401, 'unauthorized')
    switch (call) {
      case 'GET /api/auth/session':
        return json({ language: this.language })
      case 'POST /api/auth/logout':
        this.signedIn = false
        return new Response(null, { status: 204 })
      case 'PATCH /api/settings/language':
        this.language = body.language as Language
        return json({ language: this.language })
      case 'GET /api/books':
        return json(this.books)
      case 'GET /api/progress':
        return json(this.progress())
      case 'POST /api/readings': {
        if (this.trouble === 'refuses-readings') return failure(500, 'internal_error')
        const stored = this.store(body as unknown as StoredReading)
        if (this.trouble === 'lost-answer') throw new TypeError('Failed to fetch')
        return json(this.view(stored), 201)
      }
      default:
        throw new Error(`Unexpected request ${call}`)
    }
  }
}
