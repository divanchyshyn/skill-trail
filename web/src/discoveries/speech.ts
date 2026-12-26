import { useCallback, useEffect, useState } from 'react'

import type { Language } from '../types'

/** What the browser may call each language. Android writes `nb_NO` with a low line. */
const SPOKEN: Record<Language, RegExp> = {
  nb: /^(nb|no)([-_]|$)/i,
  en: /^en([-_]|$)/i,
}

/**
 * The best voice for a language, or null when there is none. One that runs on
 * the device comes first: it answers at once and needs no connection.
 */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  language: Language,
): SpeechSynthesisVoice | null {
  const score = (voice: SpeechSynthesisVoice) =>
    (voice.localService ? 4 : 0) + (/^en[-_]us/i.test(voice.lang) ? 2 : 0) + (voice.default ? 1 : 0)
  return (
    voices
      .filter((voice) => SPOKEN[language].test(voice.lang))
      .sort((a, b) => score(b) - score(a))[0] ?? null
  )
}

const speech = () => ('speechSynthesis' in window ? window.speechSynthesis : null)

export interface Reader {
  /** False when no voice fits the language. */
  available: boolean
  speaking: boolean
  speak: (text: string) => void
  stop: () => void
}

/** Reads text aloud with the voices built into the phone or computer. */
export function useReadAloud(language: Language): Reader {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    const synth = speech()
    if (!synth) return
    // The list is often empty until the browser says that the voices have arrived.
    const look = () => setVoice(pickVoice(synth.getVoices(), language))
    look()
    synth.addEventListener?.('voiceschanged', look)
    return () => synth.removeEventListener?.('voiceschanged', look)
  }, [language])

  const stop = useCallback(() => {
    speech()?.cancel()
    setSpeaking(false)
  }, [])

  useEffect(() => stop, [stop])

  const speak = useCallback(
    (text: string) => {
      const synth = speech()
      if (!synth || !voice) return
      synth.cancel()
      const words = new SpeechSynthesisUtterance(text)
      words.voice = voice
      words.lang = voice.lang.replace('_', '-')
      words.rate = 0.9
      const done = () => setSpeaking(false)
      words.addEventListener('end', done)
      words.addEventListener('error', done)
      setSpeaking(true)
      synth.speak(words)
    },
    [voice],
  )

  return { available: voice !== null, speaking, speak, stop }
}
