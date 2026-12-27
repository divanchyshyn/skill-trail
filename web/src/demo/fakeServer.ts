import { copyFor } from '../i18n'
import type {
  Book,
  Edition,
  Language,
  NewReading,
  Progress,
  Reading,
  Session,
  Submarine,
} from '../types'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const failure = (status: number, code: string) => json({ error: { code, message: code } }, status)

/** Days in a row with reading, ending today or yesterday. */
function streak(dates: string[], today: string): number {
  const read = new Set(dates)
  const before = (date: string) =>
    new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  let day = read.has(today) ? today : before(today)
  let count = 0
  for (; read.has(day); day = before(day)) count += 1
  return count
}

/** In the same order as on the real server. */
const PARTS = Object.keys(copyFor('en').workshop.parts)

/** The parts wait in a queue. The chosen one leaves it, the two passed over go to the end. */
function nextOffer(chosen: string[]): string[] {
  let queue = PARTS
  for (const part of chosen) {
    const passedOver = queue.slice(0, 3).filter((other) => other !== part)
    queue = [...queue.slice(3), ...passedOver]
  }
  return queue.slice(0, 3)
}

export const newBook = (
  id: number,
  title: string,
  finishedOn: string | null = null,
): Book => ({
  id,
  title,
  finishedOn,
  cover: null,
  pages: null,
})

type StoredReading = NewReading & { id: number; requestId?: string }

/**
 * A small stand-in for the API, for the tests and the demo page. It keeps its
 * records in memory and stores a repeated request id once, like the real one.
 */
export class FakeServer {
  signedIn = true
  /** Who signs in here, and with which password. */
  account = { id: 1, email: 'reader@example.test', password: 'three blue whales', admin: false }
  language: Language = 'en'
  books: Book[] = [newBook(1, 'Månebok')]
  /** What the library has. A search finds the titles with any of its words. */
  editions: Edition[] = []
  readings: StoredReading[] = []
  submarineName: string | null = null
  parts: string[] = []
  today = '2026-12-21'
  /** `offline` fails before the server is reached, `lost-answer` after it has done its work. */
  trouble: 'offline' | 'lost-answer' | 'refuses-readings' | 'no-room' | 'no-library' | null = null
  /** How often somebody asked, with an answer or without. */
  calls = 0

  read(bookId: number, activityDate: string, activeSeconds = 240, pages = 1): void {
    this.store({ bookId, activityDate, pages, activeSeconds })
  }

  private store(reading: Omit<StoredReading, 'id'>): StoredReading {
    const earlier = this.readings.find(
      (item) => reading.requestId !== undefined && item.requestId === reading.requestId,
    )
    if (earlier) return earlier
    const stored = { ...reading, id: (this.readings.at(-1)?.id ?? 0) + 1 }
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

  private session(): Session {
    const { id, email, admin } = this.account
    return { accountId: id, email, admin, language: this.language }
  }

  private submarine(): Submarine {
    const totalPages = this.readings.reduce((sum, item) => sum + item.pages, 0)
    const earned = Math.min(PARTS.length, Math.floor(totalPages / 10))
    const waiting = Math.max(0, earned - this.parts.length)
    return {
      name: this.submarineName,
      parts: [...this.parts],
      waiting,
      offer: waiting > 0 ? nextOffer(this.parts) : [],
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
        currentStreakDays: streak(
          this.readings.map((reading) => reading.activityDate),
          this.today,
        ),
        finishedBooks: this.books.filter((book) => book.finishedOn).length,
      },
      readings: this.readings.map((reading) => this.view(reading)),
      submarine: this.submarine(),
    }
  }

  /** Takes the place of `fetch`. */
  answer = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    this.calls += 1
    if (this.trouble === 'offline') throw new TypeError('Failed to fetch')
    const call = `${init?.method ?? 'GET'} ${String(input)}`
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    if (call === 'POST /api/auth/login') {
      const { email, password } = this.account
      if (body.email !== email || body.password !== password) {
        return failure(401, 'invalid_credentials')
      }
      this.signedIn = true
      return json(this.session())
    }
    if (call === 'POST /api/auth/logout') {
      this.signedIn = false
      return new Response(null, { status: 204 })
    }
    if (!this.signedIn) return failure(401, 'unauthorized')
    switch (call) {
      case 'GET /api/auth/session':
        return json(this.session())
      case 'PATCH /api/settings/language':
        this.language = body.language as Language
        return json(this.session())
      case 'GET /api/books':
        return json(this.books)
      case 'GET /api/progress':
        return json(this.progress())
      case 'POST /api/submarine/parts': {
        const part = String(body.part)
        if (!this.parts.includes(part)) {
          if (!this.submarine().offer.includes(part)) return failure(409, 'part_not_offered')
          this.parts.push(part)
        }
        return json(this.submarine())
      }
      case 'PUT /api/submarine/name':
        this.submarineName = body.name as string | null
        return json(this.submarine())
      case 'POST /api/readings': {
        if (this.trouble === 'refuses-readings') return failure(500, 'internal_error')
        if (this.trouble === 'no-room') return failure(409, 'account_full')
        const stored = this.store(body as unknown as StoredReading)
        if (this.trouble === 'lost-answer') throw new TypeError('Failed to fetch')
        return json(this.view(stored), 201)
      }
      case 'POST /api/books': {
        if (this.trouble === 'no-room') return failure(409, 'account_full')
        const book = newBook(this.books.length + 1, String(body.title))
        this.books.push(book)
        return json(book, 201)
      }
      case 'POST /api/covers/search': {
        if (this.trouble === 'no-library') return failure(502, 'library_unavailable')
        const words = String(body.title).toLowerCase().split(/\s+/)
        const matches = ({ title }: Edition) =>
          words.some((word) => title.toLowerCase().split(' ').includes(word))
        return json({ editions: this.editions.filter(matches) })
      }
    }
    return this.change(init?.method ?? 'GET', String(input).split('/').slice(2), body)
  }

  /** Requests about one book or reading: /api/readings/{id} and /api/books/{id}(/finish or /cover). */
  private change(
    method: string,
    [kind, id, part]: string[],
    body: Record<string, unknown>,
  ): Response {
    if (kind === 'readings') {
      const index = this.readings.findIndex((reading) => reading.id === Number(id))
      if (index < 0) return failure(404, 'reading_not_found')
      if (method === 'DELETE') {
        this.readings.splice(index, 1)
        return new Response(null, { status: 204 })
      }
      Object.assign(this.readings[index], body)
      return json(this.view(this.readings[index]))
    }
    const book = kind === 'books' && this.books.find((item) => item.id === Number(id))
    if (!book) return failure(404, 'not_found')
    if (part === 'cover') {
      const chosen = this.editions.find((edition) => edition.picture === body.picture)
      if (method === 'PUT' && !chosen) return failure(502, 'library_unavailable')
      book.cover = chosen?.preview ?? null
      book.pages = chosen?.pages ?? null
    } else if (method === 'PATCH') book.title = String(body.title)
    else book.finishedOn = method === 'PUT' ? String(body.finishedOn) : null
    return json(book)
  }
}
