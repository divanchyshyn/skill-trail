import type { Copy } from '../i18n'

/** Finishing the book that is being read now. */
export interface Finishing {
  /** So much of the book is read that the button also waits under the boat. */
  isNear: boolean
  saving: boolean
  failed: boolean
  onFinish: () => void
}

interface FinishButtonProps {
  copy: Copy
  finishing: Finishing
  /** True for a moment after a finished page, when a tap is a slip. */
  guarded?: boolean
}

/** One tap finishes the book. It can be undone on the next screen, so nothing asks first. */
export function FinishButton({ copy, finishing, guarded = false }: FinishButtonProps) {
  const { saving, failed, onFinish } = finishing
  return (
    <>
      <button
        type="button"
        className="lamp-button"
        aria-disabled={guarded || saving}
        onClick={() => {
          if (!guarded && !saving) onFinish()
        }}
      >
        {copy.stations.finish}
      </button>
      {failed && (
        <p className="reader-problem" role="alert">
          {copy.stations.failed}
        </p>
      )}
    </>
  )
}
