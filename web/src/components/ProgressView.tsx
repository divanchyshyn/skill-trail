import { dayWord, formatDate, formatDuration, formatNumber, pageWord } from '../format'
import type { Copy } from '../i18n'
import type { Language, Progress, Reading } from '../types'

interface ProgressViewProps {
  progress: Progress
  language: Language
  copy: Copy
  variant: 'adult' | 'child'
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
  const left = 78
  const right = 24
  const top = 24
  const bottom = 44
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
      <text className="chart-label" x={left - 12} y={top + 6} textAnchor="end">
        {formatDuration(highest)}
      </text>
      <text className="chart-label" x={left - 12} y={height - bottom + 6} textAnchor="end">
        {formatDuration(lowest)}
      </text>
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
      <text
        className="chart-label"
        x={readings.length === 1 ? width / 2 : left}
        y={height - 12}
        textAnchor={readings.length === 1 ? 'middle' : 'start'}
      >
        {formatDate(firstReading.activityDate, language)}
      </text>
      {readings.length > 1 && (
        <text className="chart-label" x={width - right} y={height - 12} textAnchor="end">
          {formatDate(lastReading.activityDate, language)}
        </text>
      )}
    </svg>
  )
}

export function ProgressView({ progress, language, copy, variant }: ProgressViewProps) {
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
              {[...readings].reverse().map((reading) => (
                <li key={reading.id} className="reading-row">
                  <time className="reading-date" dateTime={reading.activityDate}>
                    {formatDate(reading.activityDate, language)}
                  </time>
                  <span className="reading-book">{reading.bookTitle}</span>
                  <span className="reading-meta">
                    {formatNumber(reading.pages, language)} {pageWord(reading.pages, language)} ·{' '}
                    {formatDuration(reading.activeSeconds)} ·{' '}
                    {formatDuration(reading.secondsPerPage)} {copy.progress.perPage}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
