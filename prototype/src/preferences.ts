import { ref, watch } from 'vue'

// Use separate preferences for different Web UI mounts on the same host.
export function preference<T>(key: string, initial: T, valid: (value: T) => boolean) {
  const name = 'twc.modern.' + new URL('.', location.href).pathname + '.' + key
  const state = ref(initial)
  try {
    const saved = localStorage.getItem(name)
    if (saved !== null) {
      const value = JSON.parse(saved)
      if (valid(value)) state.value = value
    }
  } catch {
    /* Optional storage */
  }
  watch(
    state,
    (value) => {
      try {
        localStorage.setItem(name, JSON.stringify(value))
      } catch {
        /* Private browsing */
      }
    },
    { deep: true },
  )
  return state
}
