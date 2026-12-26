export type Language = 'nb' | 'en'

export interface Session {
  language: Language
}

export interface Book {
  id: number
  title: string
  finishedOn: string | null
}

export interface ProgressSummary {
  totalSeconds: number
  totalPages: number
  secondsPerPage: number | null
  currentStreakDays: number
  finishedBooks: number
}

export interface Reading {
  id: number
  bookId: number
  bookTitle: string
  activityDate: string
  pages: number
  activeSeconds: number
  secondsPerPage: number
}

export interface Submarine {
  name: string | null
  /** What is mounted, in the order it was chosen. */
  parts: string[]
  /** How many choices are open now. */
  waiting: number
  /** The parts to choose from, or none when nothing is waiting. */
  offer: string[]
}

export const PLAIN_SUBMARINE: Submarine = { name: null, parts: [], waiting: 0, offer: [] }

export interface Progress {
  today: string
  summary: ProgressSummary
  readings: Reading[]
  submarine: Submarine
}

export interface NewReading {
  bookId: number
  activityDate: string
  pages: number
  activeSeconds: number
}
