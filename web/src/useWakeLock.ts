import { useEffect } from 'react'

/**
 * Keeps the screen on while `active`. The browser drops the lock whenever the
 * page is hidden, so it is asked for again on return. Where it is missing or
 * refused (old browser, battery saver) the screen simply sleeps as usual.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stopped = false

    async function hold() {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) await next.release()
        else lock = next
      } catch {
        // Not allowed right now. The timer does not depend on it.
      }
    }

    const onVisibility = () => void hold()
    void hold()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisibility)
      lock?.release().catch(() => undefined)
    }
  }, [active])
}
