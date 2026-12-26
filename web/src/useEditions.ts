import { useEffect, useState } from 'react'

import { api } from './api'
import type { Edition } from './types'

/** What the library has: still looking, no answer, or a list that can be empty. */
export type Found = 'looking' | 'failed' | Edition[]

/** Looks a title up. A new question object asks again, also for the same title. */
export function useEditions(question: { title: string }): Found {
  const [answer, setAnswer] = useState<{ question: object; found: Found } | null>(null)

  useEffect(() => {
    let current = true
    const tell = (found: Found) => {
      if (current) setAnswer({ question, found })
    }
    api.findCovers(question.title).then(tell, () => tell('failed'))
    return () => {
      current = false
    }
  }, [question])

  return answer?.question === question ? answer.found : 'looking'
}
