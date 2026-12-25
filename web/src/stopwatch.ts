export type StopwatchPhase = 'idle' | 'running' | 'paused' | 'confirming'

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

export function elapsedMs(state: StopwatchState, now: number): number {
  if (state.phase !== 'running' || state.startedAt === null) {
    return state.accumulatedMs
  }
  return state.accumulatedMs + Math.max(0, now - state.startedAt)
}

export function startStopwatch(now: number): StopwatchState {
  return { phase: 'running', accumulatedMs: 0, startedAt: now }
}

export function pauseStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.phase !== 'running' || state.startedAt === null) return state
  return {
    phase: 'paused',
    accumulatedMs: elapsedMs(state, now),
    startedAt: null,
  }
}

export function resumeStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.phase !== 'paused') return state
  return { ...state, phase: 'running', startedAt: now }
}

export function stopStopwatch(state: StopwatchState, now: number): StopwatchState {
  if (state.phase !== 'running' && state.phase !== 'paused') return state
  return {
    phase: 'confirming',
    accumulatedMs: elapsedMs(state, now),
    startedAt: null,
  }
}

export function cancelStopwatch(): StopwatchState {
  return { ...IDLE_STOPWATCH }
}

export function elapsedWholeSeconds(ms: number): number {
  return Math.floor(Math.max(0, ms) / 1000)
}

/**
 * Reads a stopwatch written before a reload. A running one kept its start time,
 * so it simply goes on. Anything that does not make sense starts from nothing.
 */
export function restoreStopwatch(stored: unknown): StopwatchState {
  if (typeof stored !== 'object' || stored === null) return IDLE_STOPWATCH
  const { phase, accumulatedMs, startedAt } = stored as Record<string, unknown>
  if (typeof accumulatedMs !== 'number' || !Number.isFinite(accumulatedMs) || accumulatedMs < 0) {
    return IDLE_STOPWATCH
  }
  if (phase === 'running' && typeof startedAt === 'number' && Number.isFinite(startedAt)) {
    return { phase, accumulatedMs, startedAt }
  }
  if (phase === 'paused' || phase === 'confirming') {
    return { phase, accumulatedMs, startedAt: null }
  }
  return IDLE_STOPWATCH
}
