import type { Book } from '../types'

/** What the station shows: the cover of the book, or a plain sign with its title. */
export function StationPicture({ book }: { book: Pick<Book, 'title' | 'cover'> }) {
  return book.cover ? (
    <img className="station-cover" src={book.cover} alt="" />
  ) : (
    <span className="station-sign" aria-hidden="true">
      {book.title}
    </span>
  )
}
