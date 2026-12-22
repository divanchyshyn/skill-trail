import { dayWord, formatDate, formatDuration, formatNumber, pageWord } from '../format'
import type { Copy } from '../i18n'
import type { Language, Progress } from '../types'
import { ProgressChart } from './ProgressChart'

interface ProgressViewProps {
  progress: Progress
  language: Language
  copy: Copy
}

export function ProgressView({ progress, language, copy }: ProgressViewProps) {
  const { summary, readings } = progress
  const streakValue = `${formatNumber(summary.currentStreakDays, language)} ${dayWord(
    summary.currentStreakDays,
    language,
  )}`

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

      {readings.length === 0 ? (
        <div className="empty-card">
          <p>{copy.progress.noReadingsChild}</p>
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
              {[...readings].reverse().map((reading) => (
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
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
