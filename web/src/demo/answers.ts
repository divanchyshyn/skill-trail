// What the made-up server answers with.

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const done = () => new Response(null, { status: 204 })

export const failure = (status: number, code: string) =>
  json({ error: { code, message: code } }, status)
