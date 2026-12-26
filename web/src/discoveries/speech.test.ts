import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { pickVoice, useReadAloud } from './speech'

const voice = (lang: string, localService = true, name = lang) =>
  ({ lang, localService, name, default: false, voiceURI: name }) as SpeechSynthesisVoice

describe('choosing a voice', () => {
  it('finds Norwegian however the browser writes it', () => {
    for (const lang of ['nb-NO', 'nb_NO', 'no-NO', 'nb']) {
      expect(pickVoice([voice('en-US'), voice(lang)], 'nb')?.lang).toBe(lang)
    }
  })

  it('does not read Norwegian with a foreign voice', () => {
    expect(pickVoice([voice('da-DK'), voice('sv-SE'), voice('en-US')], 'nb')).toBeNull()
    expect(pickVoice([], 'nb')).toBeNull()
  })

  it('prefers a voice on the device over one that needs a connection', () => {
    const voices = [voice('nb-NO', false, 'online'), voice('nb-NO', true, 'on the device')]
    expect(pickVoice(voices, 'nb')?.name).toBe('on the device')
  })

  it('prefers American English, but not over a voice on the device', () => {
    expect(pickVoice([voice('en-GB'), voice('en-US')], 'en')?.lang).toBe('en-US')
    expect(pickVoice([voice('en-GB'), voice('en-US', false)], 'en')?.lang).toBe('en-GB')
  })
})

describe('reading aloud', () => {
  afterEach(() => vi.unstubAllGlobals())

  function fakeSpeech(first: SpeechSynthesisVoice[]) {
    let voices = first
    const target = new EventTarget()
    const synth = Object.assign(target, {
      getVoices: () => voices,
      speak: vi.fn<(words: SpeechSynthesisUtterance) => void>(),
      cancel: vi.fn(),
    })
    vi.stubGlobal('speechSynthesis', synth)
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class extends EventTarget {
        text: string
        lang = ''
        constructor(text: string) {
          super()
          this.text = text
        }
      },
    )
    return {
      synth,
      arrive(later: SpeechSynthesisVoice[]) {
        voices = later
        target.dispatchEvent(new Event('voiceschanged'))
      },
    }
  }

  it('waits for voices that arrive late', () => {
    const { arrive } = fakeSpeech([])
    const { result } = renderHook(() => useReadAloud('nb'))
    expect(result.current.available).toBe(false)
    act(() => arrive([voice('nb_NO')]))
    expect(result.current.available).toBe(true)
  })

  it('speaks, notices the end, and falls silent when the screen closes', () => {
    const { synth } = fakeSpeech([voice('nb_NO')])
    const { result, unmount } = renderHook(() => useReadAloud('nb'))
    act(() => result.current.speak('Lunde.'))
    const words = synth.speak.mock.calls[0][0]
    expect(words).toMatchObject({ text: 'Lunde.', lang: 'nb-NO' })
    expect(result.current.speaking).toBe(true)
    act(() => void words.dispatchEvent(new Event('end')))
    expect(result.current.speaking).toBe(false)

    synth.cancel.mockClear()
    unmount()
    expect(synth.cancel).toHaveBeenCalled()
  })

  it('is not available in a browser without speech', () => {
    expect(renderHook(() => useReadAloud('nb')).result.current.available).toBe(false)
  })
})
