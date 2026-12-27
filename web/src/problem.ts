import { ApiError } from './api'
import type { Copy } from './i18n'

/** What to tell somebody whose request the server refused. */
export function problemText(error: unknown, copy: Copy): string {
  const texts: Record<string, string> = copy.problems
  return (error instanceof ApiError && texts[error.code]) || copy.common.failed
}
