import { useState } from 'react'

import type { Copy } from '../i18n'
import { problemText } from '../problem'

/** Runs one request at a time and keeps what came of it, for a person to read. */
export function useRequest(copy: Copy) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')

  const clear = () => {
    setProblem('')
    setNotice('')
  }

  /** What `work` returns is shown when it is done. */
  async function run(work: () => Promise<string | void>) {
    setBusy(true)
    clear()
    try {
      setNotice((await work()) ?? '')
    } catch (error) {
      setProblem(problemText(error, copy))
    } finally {
      setBusy(false)
    }
  }

  const message = (
    <>
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
    </>
  )
  return { busy, run, message, setProblem, clear }
}
