import type { Language } from '../types'
import { useReadAloud } from './speech'
import type { FindTexts } from './texts'

interface ReadAloudButtonProps {
  text: string
  language: Language
  texts: FindTexts
}

/** Not there at all when the device has no voice for the language. */
export function ReadAloudButton({ text, language, texts }: ReadAloudButtonProps) {
  const reader = useReadAloud(language)
  if (!reader.available) return null
  return (
    <button
      type="button"
      className="read-aloud"
      onClick={() => (reader.speaking ? reader.stop() : reader.speak(text))}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {reader.speaking ? (
          <path d="M8 8h8v8H8z" />
        ) : (
          <path d="M4 10v4h3.5L12 18V6l-4.5 4zM15.5 9.5a3.6 3.6 0 0 1 0 5M18 7a7.2 7.2 0 0 1 0 10" />
        )}
      </svg>
      {reader.speaking ? texts.stop : texts.readAloud}
    </button>
  )
}
