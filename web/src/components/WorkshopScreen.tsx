import { useEffect, useState, type FormEvent } from 'react'

import { ApiError } from '../api'
import type { BoatFocus } from '../dive'
import { formatNumber } from '../format'
import type { Copy } from '../i18n'
import type { Language, Submarine } from '../types'

const NAME_LENGTH = 24
const PAGES_PER_CHOICE = 10

/** What the boat behind the Workshop looks like. */
export interface Shown {
  /** A part that is only being looked at. */
  tryOn: string | null
  focus: BoatFocus
}

interface WorkshopScreenProps {
  copy: Copy
  language: Language
  submarine: Submarine
  onShow: (shown: Shown) => void
  /** Mounts a part for good. Rejects when that did not work. */
  onChoose: (part: string) => Promise<void>
  onName: (name: string | null) => Promise<void>
  /** The offer has changed on another device. */
  onOutdated: () => void
  onClose: () => void
}

type Step =
  | { kind: 'choose'; part: string | null }
  | { kind: 'mounted'; part: string }
  | { kind: 'naming' }
  | { kind: 'named'; name: string }

/** How far up the boat has to move for the panel, which lies below it on an upright screen. */
export function lift(share: number): number {
  return window.innerHeight > window.innerWidth ? share : 0
}

/** Choosing a part for the submarine, one choice at a time, and giving it a name. */
export function WorkshopScreen({
  copy,
  language,
  submarine,
  onShow,
  onChoose,
  onName,
  onOutdated,
  onClose,
}: WorkshopScreenProps) {
  const text = copy.workshop
  const [step, setStep] = useState<Step>({ kind: 'choose', part: null })
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const labels: Partial<Record<string, readonly [name: string, does: string]>> = text.parts
  const offer = submarine.offer.flatMap((part) => {
    const label = labels[part]
    return label ? [{ part, name: label[0], does: label[1] }] : []
  })
  const selected = step.kind === 'choose' ? (offer.find(({ part }) => part === step.part)?.part ?? null) : null
  const aboutTheName = step.kind === 'naming' || step.kind === 'named'

  useEffect(() => {
    onShow({
      tryOn: selected,
      focus: {
        on: aboutTheName ? 'name' : selected,
        // The keyboard comes from below, so the question about the name is at the top.
        lift: lift(step.kind === 'naming' ? -0.12 : 0.18),
      },
    })
  }, [onShow, selected, aboutTheName, step.kind])

  function go(next: Step) {
    setProblem(null)
    setStep(next)
  }

  async function save(change: () => Promise<void>, next: Step) {
    if (saving) return
    setSaving(true)
    setProblem(null)
    try {
      await change()
      // Whoever has gone on to something else meanwhile stays there.
      setStep((now) => (now === step ? next : now))
    } catch (error) {
      setProblem(copy.common.failed)
      if (error instanceof ApiError && error.status === 409) onOutdated()
    } finally {
      setSaving(false)
    }
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if ([...trimmed].length > NAME_LENGTH) {
      setProblem(text.nameInvalid)
      return
    }
    const next: Step = trimmed ? { kind: 'named', name: trimmed } : { kind: 'choose', part: null }
    void save(() => onName(trimmed || null), next)
  }

  const askName = () => {
    setName(submarine.name ?? '')
    go({ kind: 'naming' })
  }
  const nameButton = (
    <button type="button" className="quiet-button" onClick={askName}>
      {submarine.name ? text.changeName : text.giveName}
    </button>
  )
  const problemNote = problem && (
    <p className="reader-problem" role="alert">
      {problem}
    </p>
  )

  function panel() {
    if (step.kind === 'naming') {
      return (
        <form onSubmit={saveName} noValidate>
          <h2>
            <label htmlFor="submarine-name">{text.nameQuestion}</label>
          </h2>
          <input
            id="submarine-name"
            className="large-field"
            type="text"
            autoComplete="off"
            autoFocus
            enterKeyHint="done"
            maxLength={2 * NAME_LENGTH}
            value={name}
            aria-invalid={problem !== null}
            onChange={(event) => {
              setName(event.target.value)
              setProblem(null)
            }}
          />
          {problemNote}
          <button type="submit" className="main-button" aria-disabled={saving}>
            {saving ? copy.workspace.saving : copy.notebook.save}
          </button>
          <button type="button" className="quiet-button" onClick={() => go({ kind: 'choose', part: null })}>
            {copy.workspace.cancel}
          </button>
        </form>
      )
    }

    if (step.kind === 'mounted' || step.kind === 'named') {
      const mounted = step.kind === 'mounted'
      return (
        <>
          <div role="status">
            <h2>{mounted ? labels[step.part]?.[0] : step.name}</h2>
            <p>{mounted ? text.mounted : text.named}</p>
            {mounted && submarine.parts.length === 1 && <p>{text.othersReturn}</p>}
          </div>
          {submarine.waiting > 0 ? (
            <button type="button" className="main-button" onClick={() => go({ kind: 'choose', part: null })}>
              {text.next}
            </button>
          ) : (
            <button type="button" className="main-button" onClick={onClose}>
              {copy.dive.backToDive}
            </button>
          )}
          <div className="workshop-actions">
            {mounted ? nameButton : <span />}
            {submarine.waiting > 0 && (
              <button type="button" className="quiet-button" onClick={onClose}>
                {text.later}
              </button>
            )}
          </div>
        </>
      )
    }

    if (offer.length === 0) {
      const pagesForNext = (submarine.parts.length + 1) * PAGES_PER_CHOICE
      const all = Object.keys(labels).every((part) => submarine.parts.includes(part))
      return (
        <>
          <p>
            {all ? text.allMounted : text.nextAt.replace('{depth}', formatNumber(pagesForNext * 10, language))}
          </p>
          <button type="button" className="main-button" onClick={onClose}>
            {copy.dive.backToDive}
          </button>
          <div className="workshop-actions">{nameButton}</div>
        </>
      )
    }

    return (
      <>
        <ul className="part-list" aria-label={text.choose}>
          {offer.map(({ part, name: label, does }) => (
            <li key={part}>
              <button
                type="button"
                className="part-option"
                aria-pressed={part === selected}
                disabled={saving}
                onClick={() => go({ kind: 'choose', part })}
              >
                {label}
                {part === selected && <span>{does}</span>}
              </button>
            </li>
          ))}
        </ul>
        {problemNote}
        {selected ? (
          <button
            type="button"
            className="main-button"
            aria-disabled={saving}
            onClick={() => void save(() => onChoose(selected), { kind: 'mounted', part: selected })}
          >
            {saving ? copy.workspace.saving : text.mount}
          </button>
        ) : (
          <p className="workshop-hint">{text.hint}</p>
        )}
        <div className="workshop-actions">
          {nameButton}
          <button type="button" className="quiet-button" onClick={onClose}>
            {text.later}
          </button>
        </div>
      </>
    )
  }

  const choosing = step.kind === 'choose' && offer.length > 0
  return (
    <main className={step.kind === 'naming' ? 'workshop workshop-naming' : 'workshop'}>
      <header>
        <h1 id="workspace-workshop-title" tabIndex={-1}>
          {choosing ? text.choose : text.title}
        </h1>
        {choosing && submarine.waiting > 1 && (
          <p className="workshop-count">{text.waitingMany.replace('{count}', String(submarine.waiting))}</p>
        )}
      </header>
      <div className="workshop-panel">{panel()}</div>
    </main>
  )
}
