// Stands in for the email service while the browser tests run. It takes letters
// like the real one, and shows them to the tests instead of sending them.
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'

const letters = []

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/letters') {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(letters))
    return
  }
  if (request.method !== 'POST' || request.url !== '/v1/send' || !request.headers['x-lettermint-token']) {
    response.statusCode = 404
    response.end()
    return
  }
  const pieces = []
  for await (const piece of request) pieces.push(piece)
  const { to, subject, text, html } = JSON.parse(Buffer.concat(pieces).toString('utf8'))
  letters.push({ to: to[0], subject, text, html })
  response.statusCode = 202
  response.end('{}')
}).listen(8091, '0.0.0.0')
