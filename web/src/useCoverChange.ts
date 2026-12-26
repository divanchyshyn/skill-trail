import { useState } from 'react'

import { ApiError, api } from './api'
import type { Edition } from './types'

export interface CoverChange {
  /** What is being saved: the name of a picture, or `none`. One change at a time. */
  saving: string | null
  failed: boolean
  choose: (edition: Edition) => void
  remove: () => void
}

/** Stores or removes the cover of a book. The change is over when `onChanged` is done. */
export function useCoverChange(
  bookId: number,
  onChanged: () => Promise<void>,
  onUnauthorized: () => void,
): CoverChange {
  const [saving, setSaving] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  async function change(name: string, request: () => Promise<unknown>) {
    // Two at once could reach the server in the wrong order.
    if (saving !== null) return
    setSaving(name)
    setFailed(false)
    try {
      await request()
      await onChanged()
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onUnauthorized()
      else setFailed(true)
      setSaving(null)
    }
  }

  return {
    saving,
    failed,
    choose: (edition) => void change(edition.picture, () => api.chooseCover(bookId, edition)),
    remove: () => void change('none', () => api.removeCover(bookId)),
  }
}
