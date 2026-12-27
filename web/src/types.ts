export type Language = 'nb' | 'en'

/** Who is signed in. */
export interface Session {
  accountId: number
  email: string | null
  admin: boolean
  language: Language
}

/** Who runs the app. Null when the server has not been told. */
export interface Contact {
  name: string | null
  email: string | null
}

/** What a link from an email is for, and for which address. */
export interface OpenedLink {
  purpose: 'invite' | 'password' | 'email'
  email: string
  language: Language
}

/** What the administrator needs to get into the admin area. */
export interface AdminDoor {
  hasAuthenticator: boolean
  /** Null when it is closed. */
  secondsLeft: number | null
}

export interface AdminAccount {
  id: number
  email: string | null
  admin: boolean
  joinedAt: string
  lastSeenOn: string | null
  blocked: boolean
}

export interface Invitation {
  email: string
  madeAt: string
  expiresAt: string
}

export interface SecurityEvent {
  id: number
  happenedAt: string
  kind: string
  accountId: number | null
  /** Null as well when the account is gone. */
  email: string | null
}

export interface AdminOverview {
  accounts: AdminAccount[]
  invitations: Invitation[]
  /** The newest first. */
  events: SecurityEvent[]
}

export type AccountAction = 'block' | 'unblock' | 'sign-out' | 'password-link' | 'delete'

export interface Book {
  id: number
  title: string
  finishedOn: string | null
  /** The address of its cover on our own server. */
  cover: string | null
  /** How many pages the edition with this cover has, if the library knows. */
  pages: number | null
}

/** One printing of a book in the National Library's catalogue. */
export interface Edition {
  /** The library's name for the picture of its cover. */
  picture: string
  title: string
  author: string | null
  year: string | null
  pages: number | null
  /** The picture itself, in a `data:` address. */
  preview: string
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
