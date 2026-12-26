// Stands in for the National Library while the browser tests run: the same two
// addresses, answering with books that do not exist and drawn covers.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { URL } from 'node:url'

const folder = new URL('../src/demo/covers/', import.meta.url)
const editions = JSON.parse(readFileSync(new URL('editions.json', folder), 'utf8'))
const pictureOf = ({ file }) => `URN:NBN:no-nb_drawn_${file}_C1`

const item = (edition) => ({
  metadata: {
    title: edition.title,
    creators: [edition.author],
    pageCount: edition.pages ?? 0,
    originInfo: { issued: edition.year },
  },
  _links: {
    thumbnail_large: {
      href: `https://www.nb.no/services/image/resolver/${pictureOf(edition)}/full/0,200/0/native.jpg`,
    },
  },
})

createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? '/', 'http://library')
  if (pathname === '/catalog/v1/items') {
    // The server asks for title:"the whole phrase" first, and then for title:(any of the words).
    const question = searchParams.get('q') ?? ''
    const words = question.match(/[\p{L}\d]+/gu)?.slice(1) ?? []
    const phrases = question.includes('"') ? [words.join(' ')] : words
    const items = editions
      .filter(({ title }) => phrases.some((phrase) => title.toLowerCase().includes(phrase)))
      .map(item)
    response.setHeader('Content-Type', 'application/hal+json;charset=UTF-8')
    response.end(JSON.stringify(items.length > 0 ? { _embedded: { items } } : {}))
    return
  }
  const edition = editions.find((each) => pathname.includes(`/${pictureOf(each)}/`))
  if (!edition) {
    response.statusCode = 404
    response.end()
    return
  }
  response.setHeader('Content-Type', 'image/jpeg')
  response.end(readFileSync(new URL(`${edition.file}.jpg`, folder)))
}).listen(8090, '0.0.0.0')
