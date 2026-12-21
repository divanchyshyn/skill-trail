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
