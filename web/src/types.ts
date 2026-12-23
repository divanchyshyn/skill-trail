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

export interface Progress {
  today: string
  summary: ProgressSummary
  readings: Reading[]
}

export interface NewReading {
  bookId: number
  activityDate: string
  pages: number
  activeSeconds: number
}
