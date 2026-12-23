import {
  dayWord,
  formatDate,
  formatDuration,
  formatNumber,
  pageWord,
  readingWord,
} from '../format'
import type { Copy } from '../i18n'
import {
  CHART_PAGE_SIZE,
  chartWindow,
  clampPage,
  pageCount,
  readingsInRange,
  type ChartRange,
} from '../readingHistory'
import type { Language, Progress } from '../types'
import { ProgressChart } from './ProgressChart'

const ranges: Array<{ value: ChartRange; label: keyof Copy['workspace'] }> = [
  { value: 'all', label: 'allDates' },
  { value: '30d', label: 'last30Days' },
  { value: '3m', label: 'last3Months' },
  { value: '1y', label: 'lastYear' },
]

interface ProgressPageProps {
  progress: Progress
  language: Language
  copy: Copy
  range: ChartRange
  page: number
  onRangeChange: (range: ChartRange) => void
  onPageChange: (page: number) => void
}

export function ProgressPage({
  progress,
  language,
  copy,
  range,
  page,
  onRangeChange,
  onPageChange,
}: ProgressPageProps) {
  const { summary, readings } = progress
  const matching = readingsInRange(readings, range, progress.today)
  const pages = pageCount(matching.length, CHART_PAGE_SIZE)
  const safePage = clampPage(page, matching.length, CHART_PAGE_SIZE)
  const visible = chartWindow(matching, safePage)
  const streakValue = `${formatNumber(summary.currentStreakDays, language)} ${dayWord(
    summary.currentStreakDays,
    language,
  )}`

  return (
    <>
      <header className="page-heading workspace-page-heading">
        <h1 id="workspace-progress-title" tabIndex={-1}>
          {copy.progress.title}
        </h1>
        <p className="lede">{copy.workspace.progressIntro}</p>
      </header>

      <div className="stats-grid" aria-label={copy.progress.summaryLabel}>
        <div className="stat-card stat-streak">
          <span className="stat-value">{streakValue}</span>
          <span className="stat-label">{copy.progress.streak}</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">
            {formatNumber(summary.finishedBooks, language)}
          </span>
          <span className="stat-label">{copy.progress.finishedBooks}</span>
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
          <p>{copy.progress.noReadings}</p>
          <p>
            <a className="text-link" href="#/record">
              {copy.workspace.navRecord}
            </a>
          </p>
        </div>
      ) : (
        <section className="panel chart-card progress-chart-card" aria-labelledby="chart-title">
          <h2 id="chart-title">{copy.progress.trendTitle}</h2>
          <div className="chart-toolbar">
            <div role="group" aria-label={copy.workspace.chartPeriod} className="range-switch">
              {ranges.map((option) => (
                <button
                  key={option.value}
                  className="range-option"
                  type="button"
                  aria-pressed={range === option.value}
                  onClick={() => onRangeChange(option.value)}
                >
                  {copy.workspace[option.label]}
                </button>
              ))}
            </div>
            <p className="chart-count" role="status" aria-live="polite">
              {formatNumber(matching.length, language)}{' '}
              {readingWord(matching.length, language)}
            </p>
          </div>

          {matching.length === 0 ? (
            <div className="empty-card chart-empty">
              <p>{copy.workspace.noReadingsInPeriod}</p>
              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => onRangeChange('all')}
              >
                {copy.workspace.showAllDates}
              </button>
            </div>
          ) : (
            <>
              <ProgressChart
                readings={visible}
                language={language}
                copy={copy}
                label={copy.workspace.chartLabel}
              />
              <p className="form-note">{copy.progress.trendNote}</p>
              <div className="pager" role="group" aria-label={copy.progress.trendTitle}>
                <button
                  className="button button-secondary button-small"
                  type="button"
                  onClick={() => onPageChange(safePage - 1)}
                  disabled={safePage === 0}
                >
                  {copy.workspace.newer}
                </button>
                <span className="pager-status">
                  {copy.workspace.page} {safePage + 1} {copy.workspace.of} {pages}
                </span>
                <button
                  className="button button-secondary button-small"
                  type="button"
                  onClick={() => onPageChange(safePage + 1)}
                  disabled={safePage >= pages - 1}
                >
                  {copy.workspace.older}
                </button>
              </div>
              {pages > 1 && (
                <p className="pager-range">
                  {formatDate(visible[0].activityDate, language)} –{' '}
                  {formatDate(visible[visible.length - 1].activityDate, language)}
                </p>
              )}
              <details className="chart-data">
                <summary>{copy.workspace.chartData}</summary>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{copy.workspace.dateLabel}</th>
                        <th scope="col">{copy.workspace.bookLabel}</th>
                        <th scope="col">{copy.workspace.pagesLabel}</th>
                        <th scope="col">{copy.progress.timePerPage}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((reading) => (
                        <tr key={reading.id}>
                          <td>
                            <time dateTime={reading.activityDate}>
                              {formatDate(reading.activityDate, language)}
                            </time>
                          </td>
                          <td>{reading.bookTitle}</td>
                          <td>
                            {formatNumber(reading.pages, language)}{' '}
                            {pageWord(reading.pages, language)}
                          </td>
                          <td>{formatDuration(reading.secondsPerPage)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          )}
        </section>
      )}
    </>
  )
}
