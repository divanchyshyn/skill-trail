import { useState } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'

const EXPORT_URL_LIFETIME_MS = 1000

interface SettingsPageProps {
  copy: Copy
  hideClock: boolean
  onHideClockChange: (hide: boolean) => void
  onUnauthorized: () => void
}

export function SettingsPage({
  copy,
  hideClock,
  onHideClockChange,
  onUnauthorized,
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
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <header className="page-heading workspace-page-heading">
        <h1 id="workspace-settings-title" tabIndex={-1}>
          {copy.workspace.settingsTitle}
        </h1>
        <p className="lede">{copy.workspace.settingsIntro}</p>
      </header>

      <section className="panel" aria-labelledby="clock-title">
        <div className="section-heading">
          <h2 id="clock-title">{copy.workspace.clockTitle}</h2>
        </div>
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

      <section className="panel export-panel" aria-labelledby="export-title">
        <div className="section-heading">
          <h2 id="export-title">{copy.workspace.exportTitle}</h2>
        </div>
        <p className="form-note">{copy.workspace.exportIntro}</p>
        <div className="export-actions">
          <button
            className="button button-primary"
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
          >
            {exporting ? copy.workspace.exporting : copy.workspace.downloadExport}
          </button>
        </div>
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
    </>
  )
}
