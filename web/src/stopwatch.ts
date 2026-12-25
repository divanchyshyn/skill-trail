/** Times one page. Based on clock time, so a sleeping or reloaded tab loses nothing. */

export type StopwatchPhase = 'idle' | 'running' | 'paused'

export interface StopwatchState {
  phase: StopwatchPhase
  accumulatedMs: number
  startedAt: number | null
}

export const IDLE_STOPWATCH: StopwatchState = {
  phase: 'idle',
  accumulatedMs: 0,
  startedAt: null,
}

/** The clock stops here by itself, so a forgotten one neither runs all night nor keeps the screen on. */
export const LONGEST_PAGE_MS = 60 * 60 * 1000

export function elapsedMs(state: StopwatchState, now: number): number {
  const running =
    state.phase === 'running' && state.startedAt !== null ? Math.max(0, now - state.startedAt) : 0
  return Math.min(LONGEST_PAGE_MS, state.accumulatedMs + running)
}

export function startStopwatch(now: number): StopwatchState {
  return { phase: 'running', accumulatedMs: 0, startedAt: now }
}

export function pauseStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.phase !== 'running') return state
  return { phase: 'paused', accumulatedMs: elapsedMs(state, now), startedAt: null }
}

export function resumeStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.phase !== 'paused') return state
  return { ...state, phase: 'running', startedAt: now }
}

export function elapsedWholeSeconds(ms: number): number {
  return Math.floor(Math.max(0, ms) / 1000)
}

/** Reads a stopwatch written before a reload. Anything that does not make sense starts from nothing. */
export function restoreStopwatch(stored: unknown): StopwatchState {
  if (typeof stored !== 'object' || stored === null) return IDLE_STOPWATCH
  const { phase, accumulatedMs, startedAt } = stored as Record<string, unknown>
  if (typeof accumulatedMs !== 'number' || !Number.isFinite(accumulatedMs) || accumulatedMs < 0) {
    return IDLE_STOPWATCH
  }
  if (phase === 'running' && typeof startedAt === 'number' && Number.isFinite(startedAt)) {
    return { phase, accumulatedMs, startedAt }
  }
  if (phase === 'paused') return { phase, accumulatedMs, startedAt: null }
  return IDLE_STOPWATCH
}
