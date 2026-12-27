import { ApiError } from './api'

export type BookTitleProblem = 'bookTitleRequired' | 'bookTitleInvalid'
export type AddBookProblem = BookTitleProblem | 'bookExists' | 'tooManyBooks' | 'bookSaveFailed'

/** What is wrong with a title, by the server's rules, before it is sent. */
export function bookTitleProblem(title: string): BookTitleProblem | null {
  const length = Array.from(title).length
  if (length === 0) return 'bookTitleRequired'
  if (length > 200 || /\p{Cc}/u.test(title)) return 'bookTitleInvalid'
  return null
}

/** Why the server did not add the book. */
export function addBookProblem(error: unknown): AddBookProblem {
  if (error instanceof ApiError && error.code === 'book_exists') return 'bookExists'
  if (error instanceof ApiError && error.code === 'account_full') return 'tooManyBooks'
  if (error instanceof ApiError && error.code === 'validation_error') return 'bookTitleInvalid'
  return 'bookSaveFailed'
}
