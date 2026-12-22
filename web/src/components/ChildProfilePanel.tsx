import { useEffect, useRef, useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'

const CONTROL_CHARACTER = /\p{Cc}/u

type ChildProfileError =
  | 'childNameRequired'
  | 'childNameInvalid'
  | 'childNameSaveFailed'

interface ChildProfilePanelProps {
  copy: Copy
  onUnauthorized: () => void
}

export function ChildProfilePanel({ copy, onUnauthorized }: ChildProfilePanelProps) {
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState<ChildProfileError | null>(null)
  const [notice, setNotice] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const retryButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    api
      .childProfile()
      .then((profile) => {
        if (!active) return
        setDraft(profile.displayName)
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoading(false)
        if (error instanceof ApiError && error.status === 401) {
          onUnauthorized()
          return
        }
        setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [loadAttempt, onUnauthorized])

  useEffect(() => {
    if (loadAttempt === 0 || loading) return
    if (loadError) {
      retryButtonRef.current?.focus()
    } else {
      inputRef.current?.focus()
    }
  }, [loadAttempt, loading, loadError])

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const trimmed = draft.trim()
    if (!trimmed) {
      setSaveError('childNameRequired')
      setNotice(false)
      return
    }
    const codePoints = Array.from(trimmed)
    if (codePoints.length > 60 || codePoints.some((char) => CONTROL_CHARACTER.test(char))) {
      setSaveError('childNameInvalid')
      setNotice(false)
      return
    }
    setSaving(true)
    setSaveError(null)
    setNotice(false)
    try {
      const profile = await api.renameChild(trimmed)
      setDraft(profile.displayName)
      setNotice(true)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      if (error instanceof ApiError && error.code === 'validation_error') {
        setSaveError('childNameInvalid')
      } else {
        setSaveError('childNameSaveFailed')
      }
    } finally {
      setSaving(false)
    }
  }

  function retryLoad() {
    setLoading(true)
    setLoadError(false)
    setLoadAttempt((attempt) => attempt + 1)
  }

  return (
    <section className="panel child-profile-panel" aria-labelledby="child-profile-title">
      <div className="section-heading">
        <h2 id="child-profile-title">{copy.adult.childProfileTitle}</h2>
      </div>
      <p className="form-note">{copy.adult.childProfileIntro}</p>
      {loading ? (
        <p className="form-note" role="status">
          {copy.common.loading}
        </p>
      ) : loadError ? (
        <div className="profile-load-error">
          <p className="form-error" role="alert">
            {copy.adult.childNameLoadFailed}
          </p>
          <button
            ref={retryButtonRef}
            className="button button-secondary button-small"
            type="button"
            onClick={retryLoad}
          >
            {copy.common.retry}
          </button>
        </div>
      ) : (
        <form className="profile-name-form" onSubmit={handleSave} noValidate>
          <div className="field profile-name-field">
            <label htmlFor="child-display-name">{copy.adult.childDisplayNameLabel}</label>
            <input
              ref={inputRef}
              id="child-display-name"
              type="text"
              autoComplete="off"
              value={draft}
              disabled={saving}
              onChange={(event) => {
                setDraft(event.target.value)
                setSaveError(null)
                setNotice(false)
              }}
            />
          </div>
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? copy.adult.saving : copy.adult.saveChildName}
          </button>
        </form>
      )}
      {saveError && (
        <p className="form-error profile-message" role="alert">
          {copy.adult[saveError]}
        </p>
      )}
      {notice && (
        <p className="form-success profile-message" role="status">
          {copy.adult.childNameUpdated}
        </p>
      )}
    </section>
  )
}
