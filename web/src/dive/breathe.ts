/**
 * Building the boat takes seconds on a phone. The work is cut into slices with
 * a gap between them, so the page keeps drawing and its buttons keep answering.
 */
export type Breathe = () => Promise<void>

const SLICE_MS = 14

/** Rejects with the signal's reason once the picture is no longer wanted. */
export function createBreathe(signal: AbortSignal): Breathe {
  let since = performance.now()
  return async () => {
    if (performance.now() - since < SLICE_MS) return
    await nextTask()
    signal.throwIfAborted()
    since = performance.now()
  }
}

/** Timers wait at least 4 ms once they are nested; a message does not. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(null)
  })
}
