import { type Task, percent, ratio, remaining, sizeText, statuses } from './tasks'

// Keep the original column identifiers so saved layouts still apply.
export const standardColumns = {
  name: '任务名称',
  size: '大小',
  done: '进度',
  status: '状态',
  down: '下载速度',
  up: '上传速度',
  sent: '分享率',
  eta: '剩余时间',
}
export const extraColumns = {
  added: '添加时间',
  completed: '完成时间',
  activity: '最近活动',
  downloaded: '累计下载量',
  uploaded: '累计上传量',
  left: '剩余大小',
  peers: '已连接节点',
  seeders: '做种人数',
  leechers: '下载人数',
  queue: '队列位置',
  directory: '下载目录',
}
export const columns = { ...standardColumns, ...extraColumns }
export type Key = keyof typeof columns
export type Extra = keyof typeof extraColumns
export const keys = Object.keys(columns) as Key[]
export const isExtra = (key: Key): key is Extra => Object.hasOwn(extraColumns, key)
export type Rule = { key: Key; descending: boolean }
export type Sorting = { primary?: Rule; secondary?: Rule; pinIssues: boolean }
const validRule = (r: Rule) => !!r && keys.includes(r.key) && typeof r.descending === 'boolean'
export function validSorting(s: Sorting) {
  return (
    !!s &&
    typeof s.pinIssues === 'boolean' &&
    (s.primary === undefined || validRule(s.primary)) &&
    (s.secondary === undefined || (validRule(s.secondary) && !!s.primary && s.primary.key !== s.secondary.key))
  )
}

export function changeRule(sort: Sorting, level: 'primary' | 'secondary', rule?: Rule): Sorting {
  const next = { ...sort, [level]: rule }
  if (!next.primary || next.primary.key === next.secondary?.key) next.secondary = undefined
  return next
}

const statusOrder = Object.keys(statuses)
const collator = new Intl.Collator('zh-CN', { numeric: true })
function value(t: Task, key: Key) {
  switch (key) {
    case 'name':
    case 'directory':
      return t[key]
    case 'status':
      return statusOrder.indexOf(t.status)
    case 'done':
      return percent(t)
    case 'sent': {
      const n = ratio(t)
      return n === -2 ? Infinity : n < 0 ? undefined : n
    }
    case 'eta': {
      const seconds = remaining(t)
      return Number.isFinite(seconds) ? seconds : undefined
    }
    case 'uploaded':
      return t.sent
    case 'left':
      return Math.max(0, t.size - t.done)
    case 'added':
    case 'completed':
    case 'activity':
      return (t[key] ?? 0) > 0 ? t[key] : undefined
    default: {
      const n = t[key]
      return n !== undefined && Number.isFinite(n) && n >= 0 ? n : undefined
    }
  }
}
function compare(a: Task, b: Task, rule: Rule) {
  const x = value(a, rule.key)
  const y = value(b, rule.key)
  // Missing dates, unknown scrape counts and unavailable ETAs always go last.
  if (x === y) return 0
  if (x === undefined) return 1
  if (y === undefined) return -1
  const order = typeof x === 'string' && typeof y === 'string' ? collator.compare(x, y) : x < y ? -1 : 1
  return rule.descending ? -order : order
}
export function sortTasks(tasks: Task[], { primary, secondary, pinIssues }: Sorting) {
  if (!primary && !pinIssues) return tasks
  return [...tasks].sort((a, b) => {
    if (pinIssues) {
      const left = !!a.warning || a.status === 'error'
      const right = !!b.warning || b.status === 'error'
      if (left !== right) return left ? -1 : 1
    }
    if (!primary) return 0
    return compare(a, b, primary) || (secondary ? compare(a, b, secondary) : 0)
  })
}

const pad = (n: number) => String(n).padStart(2, '0')
export function columnText(t: Task, key: Extra) {
  const n = value(t, key)
  if (typeof n === 'string') return n
  if (n === undefined) return '—'
  if (key === 'added' || key === 'completed' || key === 'activity') {
    const d = new Date(n * 1000)
    if (isNaN(d.getTime())) return '—'
    return (
      d.getFullYear() +
      '-' +
      pad(d.getMonth() + 1) +
      '-' +
      pad(d.getDate()) +
      ' ' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes())
    )
  }
  if (key === 'downloaded' || key === 'uploaded' || key === 'left') return sizeText(n)
  return String(key === 'queue' ? n + 1 : n)
}
