export type Role = 'adult' | 'child'
export type Language = 'nb' | 'en'

export interface Account {
  role: Role
  displayName: string
  language: Language | null
}

export interface ChildProfile {
  displayName: string
}

export interface Book {
  id: number
  title: string
}

export interface ProgressSummary {
  totalSeconds: number
  totalPages: number
  secondsPerPage: number | null
  currentStreakDays: number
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
