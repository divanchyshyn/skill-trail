import type { Edition } from '../types'
import list from './covers/editions.json'

const pictures = import.meta.glob<string>('./covers/*.jpg', {
  eager: true,
  import: 'default',
  query: '?inline',
})

/** Books that do not exist, with drawn covers. Real covers must stay out of the repository. */
export const MADE_UP_EDITIONS: Edition[] = list.map(({ file, title, author, year, pages }) => ({
  picture: `URN:NBN:no-nb_drawn_${file}_C1`,
  title,
  author,
  year,
  pages,
  preview: pictures[`./covers/${file}.jpg`],
}))
