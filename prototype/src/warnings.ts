import type { Row } from './client'
import type { Task } from './tasks'

// Tracker responses and errorString can contain private URLs, keys and file
// paths. Return only local translation keys, never the server's free text.
function trackerReason(message?: string, timedOut = false) {
  const text = typeof message === 'string' ? message : ''
  if (/could not connect to tracker|connection refused/i.test(text)) return '无法连接到 Tracker'
  if (timedOut || /timed? ?out|did not respond/i.test(text)) return 'Tracker 响应超时'
  if (/could not resolve|couldn't resolve|name resolution/i.test(text)) return '无法解析 Tracker 域名'
}

export function warningFor(row: Pick<Row, 'error' | 'errorString' | 'trackerStats'>): Task['warning'] {
  const { error, errorString, trackerStats } = row
  if (error === 3) {
    const label = '本地文件错误'
    if (/no space left on device/i.test(errorString || '')) return { label, reason: '磁盘空间不足' }
    if (/permission denied/i.test(errorString || '')) return { label, reason: '文件访问权限不足' }
    return { label }
  }
  if (error && error !== 1 && error !== 2) return { label: '任务异常' }

  // A daemon can report error=0 even when every announce has failed.
  // Ignore missing stats, inactive trackers and pending first announces.
  const failed =
    trackerStats.length > 0 &&
    trackerStats.every(
      (s) =>
        s.announceState !== 0 &&
        s.lastAnnounceSucceeded === false &&
        s.hasAnnounced !== false &&
        (s.hasAnnounced || s.lastAnnounceTimedOut || s.lastAnnounceResult?.trim()),
    )
  if (!error && !failed) return
  const label = error === 2 ? 'Tracker 错误' : 'Tracker 警告'
  const reason = error && trackerReason(errorString)
  if (reason) return { label, reason }
  if (!failed) return { label }
  const causes = new Set(trackerStats.map((s) => trackerReason(s.lastAnnounceResult, s.lastAnnounceTimedOut)))
  return { label, reason: (causes.size === 1 && causes.values().next().value) || '所有 Tracker 汇报失败' }
}
