import { useState } from 'react'

import { api } from '../api'
import type { Copy } from '../i18n'
import type { Language } from '../types'
import { LanguageSwitch } from './LanguageSwitch'

const EXPORT_URL_LIFETIME_MS = 1000

interface SettingsPageProps {
  copy: Copy
  language: Language
  languagePending: boolean
  languageError: boolean
  onLanguageChange: (language: Language) => void
  hideClock: boolean
  onHideClockChange: (hide: boolean) => void
  signingOut: boolean
  logoutError: boolean
  onSignOut: () => void
  onWorkshop: () => void
  email: string | null
  onAccount: () => void
  /** Only for the administrator. */
  onAdmin?: () => void
}

export function SettingsPage({
  copy,
  language,
  languagePending,
  languageError,
  onLanguageChange,
  hideClock,
  onHideClockChange,
  signingOut,
  logoutError,
  onSignOut,
  onWorkshop,
  email,
  onAccount,
  onAdmin,
}: SettingsPageProps) {
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const [exportNotice, setExportNotice] = useState(false)

  async function handleExport() {
    if (exporting) return
    setExporting(true)
    setExportError(false)
    setExportNotice(false)
    try {
      const archive = await api.downloadExport()
      const url = URL.createObjectURL(archive)
      const link = document.createElement('a')
      link.href = url
      link.download = 'skill-trail-export.zip'
      link.style.display = 'none'
      document.body.append(link)
      try {
        link.click()
      } finally {
        // Safari may start a blob download after this task. Keep the URL alive
        // long enough for the browser to read the archive, then release both.
        window.setTimeout(() => {
          link.remove()
          URL.revokeObjectURL(url)
        }, EXPORT_URL_LIFETIME_MS)
      }
      setExportNotice(true)
    } catch {
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="area-page">
      <section className="settings-group" aria-labelledby="clock-title">
        <h2 id="clock-title">{copy.workspace.clockTitle}</h2>
        <label className="switch-row">
          <input
            type="checkbox"
            role="switch"
            checked={!hideClock}
            onChange={(event) => onHideClockChange(!event.target.checked)}
          />
          <span>{copy.workspace.showClock}</span>
        </label>
        <p className="form-note">{copy.workspace.clockNote}</p>
      </section>

      <section className="settings-group" aria-labelledby="language-title">
        <h2 id="language-title">{copy.common.language}</h2>
        <LanguageSwitch
          language={language}
          label={copy.common.language}
          onChange={onLanguageChange}
          disabled={languagePending}
        />
        {languageError && (
          <p className="form-error" role="alert">
            {copy.common.languageFailed}
          </p>
        )}
      </section>

      <section className="settings-group" aria-labelledby="submarine-title">
        <h2 id="submarine-title">{copy.workshop.settingsTitle}</h2>
        <button className="button button-secondary" type="button" onClick={onWorkshop}>
          {copy.workshop.open}
        </button>
      </section>

      <section className="settings-group" aria-labelledby="export-title">
        <h2 id="export-title">{copy.workspace.exportTitle}</h2>
        <p className="form-note">{copy.workspace.exportIntro}</p>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void handleExport()}
          disabled={exporting}
        >
          {exporting ? copy.workspace.exporting : copy.workspace.downloadExport}
        </button>
        {exportError && (
          <p className="form-error" role="alert">
            {copy.workspace.exportFailed}
          </p>
        )}
        {exportNotice && (
          <p className="form-success" role="status">
            {copy.workspace.exportStarted}
          </p>
        )}
      </section>

      <section className="settings-group" aria-labelledby="account-title">
        <h2 id="account-title">{copy.account.settingsTitle}</h2>
        <p className="account-address">{email}</p>
        <div className="form-actions">
          <button className="button button-secondary" type="button" onClick={onAccount}>
            {copy.account.open}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
          >
            {signingOut ? copy.common.loading : copy.common.signOut}
          </button>
        </div>
        {logoutError && (
          <p className="form-error" role="alert">
            {copy.common.logoutFailed}
          </p>
        )}
      </section>

      {onAdmin && (
        <section className="settings-group" aria-labelledby="admin-title">
          <h2 id="admin-title">{copy.admin.settingsTitle}</h2>
          <p className="form-note">{copy.admin.settingsNote}</p>
          <button className="button button-secondary" type="button" onClick={onAdmin}>
            {copy.admin.open}
          </button>
        </section>
      )}
    </div>
  )
}
