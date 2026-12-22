import { useState } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'
import { ChildProfilePanel } from './ChildProfilePanel'

const EXPORT_URL_LIFETIME_MS = 1000

interface SettingsPageProps {
  copy: Copy
  onUnauthorized: () => void
}

export function SettingsPage({ copy, onUnauthorized }: SettingsPageProps) {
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
      <header className="page-heading adult-page-heading">
        <h1 id="adult-settings-title" tabIndex={-1}>
          {copy.adult.settingsTitle}
        </h1>
        <p className="lede">{copy.adult.settingsIntro}</p>
      </header>

      <section className="panel export-panel" aria-labelledby="export-title">
        <div className="section-heading">
          <h2 id="export-title">{copy.adult.exportTitle}</h2>
        </div>
        <p className="form-note">{copy.adult.exportIntro}</p>
        <div className="export-actions">
          <button
            className="button button-primary"
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
          >
            {exporting ? copy.adult.exporting : copy.adult.downloadExport}
          </button>
        </div>
        {exportError && (
          <p className="form-error" role="alert">
            {copy.adult.exportFailed}
          </p>
        )}
        {exportNotice && (
          <p className="form-success" role="status">
            {copy.adult.exportStarted}
          </p>
        )}
      </section>

      <ChildProfilePanel copy={copy} onUnauthorized={onUnauthorized} />
    </>
  )
}
