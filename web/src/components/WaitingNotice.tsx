import type { Copy } from '../i18n'

interface WaitingNoticeProps {
  copy: Copy
  /** How many pages could not be sent. Nothing is shown for none. */
  pages: number
  onRetry: () => void
}

/** Says plainly that pages are kept here until the connection is back. */
export function WaitingNotice({ copy, pages, onRetry }: WaitingNoticeProps) {
  return (
    <div role="status">
      {pages > 0 && (
        <p className="waiting-notice">
          <span>
            {pages === 1
              ? copy.reading.waitingOne
              : copy.reading.waitingMany.replace('{count}', String(pages))}
          </span>
          <button type="button" className="quiet-button" onClick={onRetry}>
            {copy.reading.tryNow}
          </button>
        </p>
      )}
    </div>
  )
}
