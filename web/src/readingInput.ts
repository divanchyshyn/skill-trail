import type { NewReading } from './types'

/** One reading as it was typed. */
export interface ReadingInput {
  date: string
  pages: string
  minutes: string
  seconds: string
}

export type ReadingInputError =
  | 'dateRequired'
  | 'dateFuture'
  | 'pagesInvalid'
  | 'minutesInvalid'
  | 'secondsInvalid'
  | 'timeInvalid'

const LARGEST = 2_147_483_647

const isWhole = (text: string) => /^\d+$/.test(text.trim())

/** The same rules as the server, so a mistake is explained next to the field. */
export function parseReading(
  { date, pages, minutes, seconds }: ReadingInput,
  today: string,
): Omit<NewReading, 'bookId'> | ReadingInputError {
  if (!date) return 'dateRequired'
  if (date > today) return 'dateFuture'
  if (!isWhole(pages) || Number(pages) < 1 || Number(pages) > LARGEST) return 'pagesInvalid'
  if (!isWhole(minutes)) return 'minutesInvalid'
  if (!isWhole(seconds) || Number(seconds) > 59) return 'secondsInvalid'
  const activeSeconds = Number(minutes) * 60 + Number(seconds)
  if (activeSeconds < 1 || activeSeconds > LARGEST) return 'timeInvalid'
  return { activityDate: date, pages: Number(pages), activeSeconds }
}
