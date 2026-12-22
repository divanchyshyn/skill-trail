import { useState } from 'react'

import { ApiError, api } from '../api'
import {
  formatDate,
  formatDuration,
  formatNumber,
  pageWord,
  readingWord,
} from '../format'
import type { Copy } from '../i18n'
import {
  HISTORY_PAGE_SIZE,
  clampPage,
  historyWindow,
  pageCount,
  sortNewestFirst,
} from '../readingHistory'
import type { Book, Language, NewReading, Reading } from '../types'
import { ReadingFields } from './ReadingFields'

type HistoryActionError = 'readingMissing' | 'deleteReadingFailed'
type HistoryActionNotice = 'readingUpdated' | 'readingDeleted'

interface HistoryPageProps {
  readings: Reading[]
  books: Book[]
  today: string
  copy: Copy
  language: Language
  page: number
  onPageChange: (page: number) => void
  addOpen: boolean
  onAddOpenChange: (open: boolean) => void
  onAddReading: (reading: NewReading) => Promise<void>
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
}

export function HistoryPage({
  readings,
  books,
  today,
  copy,
  language,
  page,
  onPageChange,
  addOpen,
  onAddOpenChange,
  onAddReading,
  onRefresh,
  onUnauthorized,
}: HistoryPageProps) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<HistoryActionError | null>(null)
  const [actionNotice, setActionNotice] = useState<HistoryActionNotice | null>(null)

  const descending = sortNewestFirst(readings)
  const pages = pageCount(descending.length, HISTORY_PAGE_SIZE)
  const safePage = clampPage(page, descending.length, HISTORY_PAGE_SIZE)
  const visible = historyWindow(descending, safePage)
  const activeEditingId =
    editingId !== null && visible.some((reading) => reading.id === editingId)
      ? editingId
      : null

  function beginEdit(reading: Reading) {
    setEditingId(reading.id)
    setActionError(null)
    setActionNotice(null)
  }

  async function handleUpdate(readingId: number, nextReading: NewReading) {
    setActionError(null)
    setActionNotice(null)
    try {
      await api.updateReading(readingId, nextReading)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        setEditingId(null)
        setActionError('readingMissing')
        await onRefresh()
        return
      }
      throw error
    }
    setEditingId(null)
    setActionNotice('readingUpdated')
    await onRefresh()
  }

  async function handleDelete(reading: Reading) {
    if (!window.confirm(copy.adult.deleteReadingConfirm)) return
    setDeletingId(reading.id)
    setActionError(null)
    setActionNotice(null)
    try {
      await api.deleteReading(reading.id)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        setActionError('readingMissing')
        await onRefresh()
        return
      }
      setActionError('deleteReadingFailed')
      return
    } finally {
      setDeletingId(null)
    }
    setActionNotice('readingDeleted')
    await onRefresh()
  }

  return (
    <>
      <header className="page-heading adult-page-heading">
        <h1 id="adult-history-title" tabIndex={-1}>
          {copy.adult.historyTitle}
        </h1>
        <p className="lede">{copy.adult.historyIntro}</p>
      </header>

      <div className="section-actions">
        <button
          className={addOpen ? 'button button-secondary' : 'button button-primary'}
          type="button"
          onClick={() => onAddOpenChange(!addOpen)}
          aria-expanded={addOpen}
          aria-controls="history-add-form"
        >
          {addOpen ? copy.adult.cancel : copy.adult.addPastReading}
        </button>
      </div>

      {addOpen && (
        <article
          id="history-add-form"
          className="entry-card history-add-card"
          aria-labelledby="manual-title"
        >
          <h2 id="manual-title">{copy.adult.manualTitle}</h2>
          <p className="form-note">{copy.adult.manualIntro}</p>
          <ReadingFields
            uid="manual"
            copy={copy}
            books={books}
            today={today}
            initialSeconds={0}
            submitLabel={copy.adult.saveReading}
            onSubmit={onAddReading}
            onUnauthorized={onUnauthorized}
          />
        </article>
      )}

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
          <p>{copy.adult.historyEmpty}</p>
        </div>
      ) : (
        <section className="panel readings-card history-list-card" aria-labelledby="history-list-title">
          <h2 id="history-list-title">{copy.progress.readingsTitle}</h2>
          <ol className="reading-list">
            {visible.map((reading) => {
              if (activeEditingId === reading.id) {
                return (
                  <li key={reading.id} className="reading-row reading-row-editing">
                    <h3>{copy.adult.editReadingTitle}</h3>
                    <ReadingFields
                      uid={`edit-reading-${reading.id}`}
                      copy={copy}
                      books={books}
                      today={today}
                      initialBookId={reading.bookId}
                      initialDate={reading.activityDate}
                      initialPages={reading.pages}
                      initialSeconds={reading.activeSeconds}
                      submitLabel={copy.adult.saveChanges}
                      onSubmit={(nextReading) => handleUpdate(reading.id, nextReading)}
                      onUnauthorized={onUnauthorized}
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
                  </div>
                </li>
              )
            })}
          </ol>

          <div className="pager" aria-label={copy.adult.historyTitle}>
            <button
              className="button button-secondary button-small"
              type="button"
              onClick={() => onPageChange(safePage - 1)}
              disabled={safePage === 0}
            >
              {copy.adult.newer}
            </button>
            <span className="pager-status">
              {copy.adult.page} {safePage + 1} {copy.adult.of} {pages}
            </span>
            <button
              className="button button-secondary button-small"
              type="button"
              onClick={() => onPageChange(safePage + 1)}
              disabled={safePage >= pages - 1}
            >
              {copy.adult.older}
            </button>
          </div>
          <p className="pager-range">
            {formatNumber(readings.length, language)}{' '}
            {readingWord(readings.length, language)}
          </p>
        </section>
      )}
    </>
  )
}
