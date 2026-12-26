/** The address of each photo. The files are downloaded only when a picture is shown. */
const files = import.meta.glob<string>('./photos/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

export function photoOf(findId: string): string {
  return files[`./photos/${findId}.webp`] ?? ''
}
