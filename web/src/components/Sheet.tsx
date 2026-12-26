import { useLayoutEffect, useRef, type ReactNode } from 'react'

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
}

/** A panel over the page. Escape and the phone's back button close it. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    // Closing gives the focus back to the button that opened it.
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="sheet-title"
      onClose={() => {
        // The event comes a moment late, and the panel may be open again by then.
        if (!dialog.current?.open) onClose()
      }}
    >
      <h2 id="sheet-title" tabIndex={-1} autoFocus>
        {title}
      </h2>
      {children}
    </dialog>
  )
}
