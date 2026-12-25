import type { Copy } from '../i18n'
import type { Book } from '../types'

interface BookPickerProps {
  copy: Copy
  books: Book[]
  currentId: number | null
  onChoose: (bookId: number) => void
  onAddBook: () => void
  onClose: () => void
}

/** Choosing among the books that are not finished. */
export function BookPicker({
  copy,
  books,
  currentId,
  onChoose,
  onAddBook,
  onClose,
}: BookPickerProps) {
  return (
    <section
      className="reader-card book-picker"
      role="dialog"
      aria-labelledby="book-picker-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <h2 id="book-picker-title">{copy.dive.whichBook}</h2>
      <ul>
        {books
          .filter((book) => book.finishedOn === null)
          .map((book) => (
            <li key={book.id}>
              <button
                type="button"
                className="book-option"
                aria-pressed={book.id === currentId}
                autoFocus={book.id === currentId}
                onClick={() => onChoose(book.id)}
              >
                {book.title}
              </button>
            </li>
          ))}
      </ul>
      <div className="reader-card-actions">
        <button type="button" className="quiet-button" onClick={onAddBook}>
          {copy.dive.addBook}
        </button>
        <button type="button" className="quiet-button" onClick={onClose}>
          {copy.dive.close}
        </button>
      </div>
    </section>
  )
}
