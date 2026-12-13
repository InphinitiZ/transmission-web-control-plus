import { ref, shallowRef, onMounted, onUnmounted } from 'vue'
import { describe } from './i18n'
import { useConnection } from './remote'

// Each inspector tab is keyed by task hash. Ignore late responses after
// navigation, and keep edits independent of the background list refresh.
export function useResource<T>(read: () => Promise<T>, interval = 0, enabled: () => boolean = () => true) {
  const data = shallowRef<T>()
  const error = ref('')
  const loading = ref(false)
  const connection = useConnection()
  let disposed = false
  let timer: number | undefined
  async function reload() {
    if (loading.value || disposed) return
    loading.value = true
    error.value = ''
    try {
      const result = await read()
      if (!disposed) data.value = result
    } catch (e) {
      if (!disposed) error.value = describe(e)
    } finally {
      loading.value = false
    }
  }
  onMounted(() => {
    if (enabled()) void reload()
    if (interval)
      timer = window.setInterval(() => {
        if (
          !document.hidden &&
          !connection.busy.value &&
          !connection.error.value &&
          connection.auto.value &&
          enabled()
        )
          void reload()
      }, interval)
  })
  onUnmounted(() => {
    disposed = true
    clearInterval(timer)
  })
  return { data, error, loading, reload }
}
