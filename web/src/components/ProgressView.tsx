import { useState } from 'react'

import { ApiError } from '../api'
import { dayWord, formatDate, formatDuration, formatNumber, pageWord } from '../format'
import type { Copy } from '../i18n'
import type { Book, Language, NewReading, Progress, Reading } from '../types'
import { ReadingFields } from './ReadingFields'

export interface ReadingEditing {
  books: Book[]
  today: string
  updateReading: (id: number, reading: NewReading) => Promise<void>
  deleteReading: (id: number) => Promise<void>
  refresh: () => Promise<void>
  onUnauthorized: () => void
}

type ReadingActionError = 'readingMissing' | 'deleteReadingFailed'
type ReadingActionNotice = 'readingUpdated' | 'readingDeleted'

interface ProgressViewProps {
  progress: Progress
  language: Language
  copy: Copy
  variant: 'adult' | 'child'
  editing?: ReadingEditing
}

function ProgressChart({
  readings,
  language,
  copy,
}: {
  readings: Reading[]
  language: Language
  copy: Copy
}) {
  const width = 720
  const height = 250
  const left = 18
  const right = 18
  const top = 22
  const bottom = 22
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const values = readings.map((reading) => reading.secondsPerPage)
  const lowest = Math.min(...values)
  const highest = Math.max(...values)
  const span = highest - lowest

  const pointX = (index: number) => {
    if (readings.length === 1) return left + plotWidth / 2
    return left + (index * plotWidth) / (readings.length - 1)
  }
  const pointY = (value: number) => {
    if (span === 0) return top + plotHeight / 2
    return top + ((highest - value) / span) * plotHeight
  }
  const points = readings
    .map((reading, index) => `${pointX(index)},${pointY(reading.secondsPerPage)}`)
    .join(' ')
  const firstReading = readings[0]
  const lastReading = readings[readings.length - 1]

  return (
    <div className="chart-frame">
      <div className="chart-scale" aria-hidden="true">
        <span>{formatDuration(highest)}</span>
        <span>{formatDuration(lowest)}</span>
      </div>
      <svg
        className="progress-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={copy.progress.chartLabel}
      >
        <line
          className="chart-guide"
          x1={left}
          x2={width - right}
          y1={top}
          y2={top}
        />
        <line
          className="chart-guide"
          x1={left}
          x2={width - right}
          y1={height - bottom}
          y2={height - bottom}
        />
        {readings.length > 1 && (
          <polyline className="chart-line" points={points} vectorEffect="non-scaling-stroke" />
        )}
        {readings.map((reading, index) => (
          <circle
            className="chart-point"
            key={reading.id}
            cx={pointX(index)}
            cy={pointY(reading.secondsPerPage)}
            r="7"
          >
            <title>
              {formatDate(reading.activityDate, language)}: {reading.bookTitle} —{' '}
              {formatDuration(reading.secondsPerPage)} {copy.progress.perPage}
            </title>
          </circle>
        ))}
      </svg>
      <div
        className={
          readings.length === 1 ? 'chart-dates chart-dates-single' : 'chart-dates'
        }
        aria-hidden="true"
      >
        <span>{formatDate(firstReading.activityDate, language)}</span>
        {readings.length > 1 && (
          <span>{formatDate(lastReading.activityDate, language)}</span>
        )}
      </div>
    </div>
  )
}

export function ProgressView({
  progress,
  language,
  copy,
  variant,
  editing,
}: ProgressViewProps) {
  const { summary, readings } = progress
  const [editingId, setEditingId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<ReadingActionError | null>(null)
  const [actionNotice, setActionNotice] = useState<ReadingActionNotice | null>(null)
  const activeEditingId =
    editingId !== null && readings.some((reading) => reading.id === editingId)
      ? editingId
      : null
  const streakValue = `${formatNumber(summary.currentStreakDays, language)} ${dayWord(
    summary.currentStreakDays,
    language,
  )}`

  function beginEdit(reading: Reading) {
    setEditingId(reading.id)
    setActionError(null)
    setActionNotice(null)
  }

  async function handleUpdate(readingId: number, reading: NewReading) {
    if (!editing) return
    setActionError(null)
    setActionNotice(null)
    try {
      await editing.updateReading(readingId, reading)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        editing.onUnauthorized()
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        setEditingId(null)
        setActionError('readingMissing')
        await editing.refresh()
        return
      }
      throw error
    }
    setEditingId(null)
    setActionNotice('readingUpdated')
    await editing.refresh()
  }

  async function handleDelete(reading: Reading) {
    if (!editing || !window.confirm(copy.adult.deleteReadingConfirm)) return
    setDeletingId(reading.id)
    setActionError(null)
    setActionNotice(null)
    try {
      await editing.deleteReading(reading.id)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        editing.onUnauthorized()
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        setActionError('readingMissing')
        await editing.refresh()
        return
      }
      setActionError('deleteReadingFailed')
      return
    } finally {
      setDeletingId(null)
    }
    setActionNotice('readingDeleted')
    await editing.refresh()
  }

  return (
    <section className="progress-section" aria-labelledby="progress-title">
      <div className="section-heading">
        <h2 id="progress-title">{copy.progress.title}</h2>
      </div>

      <div className="stats-grid" aria-label={copy.progress.summaryLabel}>
        <div className="stat-card stat-streak">
          <span className="stat-value">{streakValue}</span>
          <span className="stat-label">{copy.progress.streak}</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{formatDuration(summary.totalSeconds)}</span>
          <span className="stat-label">{copy.progress.totalTime}</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{formatNumber(summary.totalPages, language)}</span>
          <span className="stat-label">{copy.progress.totalPages}</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">
            {summary.secondsPerPage === null ? '—' : formatDuration(summary.secondsPerPage)}
          </span>
          <span className="stat-label">{copy.progress.timePerPage}</span>
        </div>
      </div>

      {actionError && (
        <p className="form-error reading-action-message" role="alert">
          {copy.adult[actionError]}
        </p>
      )}
      {actionNotice && (
        <p className="form-success reading-action-message" role="status">
          {copy.adult[actionNotice]}
        </p>
      )}

      {readings.length === 0 ? (
        <div className="empty-card">
          <p>{variant === 'child' ? copy.progress.noReadingsChild : copy.progress.noReadingsAdult}</p>
        </div>
      ) : (
        <div className="progress-detail">
          <div className="panel chart-card">
            <h3>{copy.progress.trendTitle}</h3>
            <ProgressChart readings={readings} language={language} copy={copy} />
            <p className="form-note">{copy.progress.trendNote}</p>
          </div>

          <div className="panel readings-card">
            <h3>{copy.progress.readingsTitle}</h3>
            <ol className="reading-list">
              {[...readings].reverse().map((reading) => {
                if (editing && activeEditingId === reading.id) {
                  return (
                    <li key={reading.id} className="reading-row reading-row-editing">
                      <h4>{copy.adult.editReadingTitle}</h4>
                      <ReadingFields
                        uid={`edit-reading-${reading.id}`}
                        copy={copy}
                        books={editing.books}
                        today={editing.today}
                        initialBookId={reading.bookId}
                        initialDate={reading.activityDate}
                        initialPages={reading.pages}
                        initialSeconds={reading.activeSeconds}
                        submitLabel={copy.adult.saveChanges}
                        onSubmit={(nextReading) => handleUpdate(reading.id, nextReading)}
                        onUnauthorized={editing.onUnauthorized}
                        onCancel={() => {
                          setEditingId(null)
                          setActionError(null)
                        }}
                        cancelLabel={copy.adult.cancel}
                      />
                    </li>
                  )
                }

                return (
                  <li key={reading.id} className="reading-row">
                    <div className="reading-summary">
                      <div className="reading-details">
                        <time className="reading-date" dateTime={reading.activityDate}>
                          {formatDate(reading.activityDate, language)}
                        </time>
                        <span className="reading-book">{reading.bookTitle}</span>
                        <span className="reading-meta">
                          {formatNumber(reading.pages, language)}{' '}
                          {pageWord(reading.pages, language)} ·{' '}
                          {formatDuration(reading.activeSeconds)} ·{' '}
                          {formatDuration(reading.secondsPerPage)} {copy.progress.perPage}
                        </span>
                      </div>
                      {variant === 'adult' && editing && (
                        <div className="reading-actions">
                          <button
                            className="button button-secondary button-small"
                            type="button"
                            onClick={() => beginEdit(reading)}
                            disabled={deletingId !== null || activeEditingId !== null}
                          >
                            {copy.adult.editReading}
                          </button>
                          <button
                            className="button button-secondary button-small"
                            type="button"
                            onClick={() => void handleDelete(reading)}
                            disabled={deletingId !== null || activeEditingId !== null}
                          >
                            {deletingId === reading.id
                              ? copy.adult.deleting
                              : copy.adult.deleteReading}
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
