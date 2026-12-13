export const statuses = {
  downloading: '下载中',
  seeding: '做种中',
  paused: '已暂停',
  waiting: '等待中',
  checking: '校验中',
  error: '有错误',
}
export type Status = keyof typeof statuses
export const statusFilters = { ...statuses, active: '活动中', warning: '有警告' }
export type Kind = 'iso' | 'video' | 'folder' | 'audio' | 'archive' | 'book'
export type Task = {
  id: number
  hash?: string
  sequential?: boolean
  group?: string
  labels?: string[]
  hosts?: string[]
  speed?: { downloadLimit: number; downloadLimited: boolean; uploadLimit: number; uploadLimited: boolean }
  shareRatio?: number
  eta?: number
  running?: boolean
  warning?: { label: string; reason?: string }
  verified?: number
  name: string
  kind: Kind
  status: Status
  size: number // MiB
  done: number
  down: number
  up: number
  sent: number
  downloaded?: number
  added?: number
  completed?: number
  activity?: number
  queue?: number
  seeders?: number
  leechers?: number
  peers: number
  label: string
  tracker: string
  directory: string
}
export type Filter = { type: 'status' | 'label' | 'tracker'; value: string }
// Warnings are independent of the transfer state. A download can match both.
export const hasWarning = (task: Task) => !!task.warning && task.status !== 'error'
// A running torrent may be idle. Only actual traffic counts as active here.
export const transferring = (task: Task) => task.down > 0 || task.up > 0
export function matchesStatus(task: Task, value: string) {
  if (value === 'active') return transferring(task)
  if (value === 'warning') return hasWarning(task)
  return task.status === value
}
export type Facets = Record<Filter['type'] | 'directory', Map<string, number>>
export function countFacets(tasks: Task[]): Facets {
  const counts: Facets = { status: new Map(), label: new Map(), tracker: new Map(), directory: new Map() }
  function add(key: keyof Facets, name: string) {
    if (name) counts[key].set(name, (counts[key].get(name) || 0) + 1)
  }
  for (const task of tasks) {
    add('status', task.status)
    if (transferring(task)) add('status', 'active')
    if (hasWarning(task)) add('status', 'warning')
    add('directory', task.directory)
    for (const tag of labelsOf(task)) add('label', tag)
    for (const host of hostsOf(task)) add('tracker', host)
  }
  return counts
}
export type Management = 'rename' | 'location' | 'sequential' | 'replace' | 'group'
export type Action = Management | 'start' | 'pause' | 'delete' | 'label' | 'verify' | 'limits'
export const identity = (t: Task) => t.hash || String(t.id)
export const labelsOf = (t: Task) => t.labels ?? (t.label ? [t.label] : [])
export const hostsOf = (t: Task) => t.hosts ?? (t.tracker ? [t.tracker] : [])
export const trackers = ['open.stealth.si', 'tracker.opentrackr.org', 'tracker.torrent.eu.org']
export const colors = ['#9562e8', '#fa9e3c', '#ec688c', '#438ef0', '#16b89a', '#69788f']
export const labels = ['电影', '剧集', '音乐', '软件', '学习资料'].map((name, i) => ({ name, color: colors[i] }))

// Independent of all network and RPC code. All names, rates and peers are sample data.
type Sample = [string, Kind, number, Status, number, number, number, number, number]
const samples: Sample[] = [
  ['Ubuntu 24.04.2 Desktop amd64.iso', 'iso', 5.81, 'downloading', 68.4, 12.6, 1.24, 0.16, 3],
  ['星际穿越 Interstellar (2014) 2160p UHD BluRay.mkv', 'video', 62.37, 'downloading', 42.8, 8.35, 0.82, 0.31, 0],
  ['Planet Earth III 地球脉动 第三季 4K', 'folder', 83.62, 'downloading', 85.2, 6.52, 1.68, 0.63, 1],
  ['坂本龙一 - 12 (2023) [FLAC 24bit]', 'audio', 0.76, 'downloading', 27.6, 3.28, 0.37, 0.08, 2],
  ['Blender 4.3.2 macOS arm64.dmg', 'archive', 0.36, 'seeding', 100, 0, 0.82, 2.48, 3],
  ['沙丘 2 Dune Part Two (2024) 4K HDR.mkv', 'video', 32.46, 'seeding', 100, 0, 0.65, 1.36, 0],
  ['National Geographic 2024 合集', 'folder', 12.83, 'paused', 56.3, 0, 0, 0.74, 4],
  ['The Last of Us S01 1080p WEB-DL', 'folder', 18.52, 'waiting', 0, 0, 0, 0, 1],
  ['Debian 12.8.0 amd64 DVD-1.iso', 'iso', 3.74, 'seeding', 100, 0, 0.24, 3.28, 3],
  ['Daft Punk - Random Access Memories [FLAC]', 'audio', 0.61, 'seeding', 100, 0, 0.13, 1.82, 2],
  ['开源字体合集 2025.zip', 'archive', 1.26, 'error', 18.6, 0, 0, 0.04, 4],
  ['Big Buck Bunny 4K 60fps.mp4', 'video', 1.22, 'seeding', 100, 0, 0.56, 3.01, 0],
  ['Python 数据分析课程与示例', 'folder', 28.7, 'downloading', 12.9, 1.85, 0.43, 0.09, 4],
  ['Sintel (2010) 4K.mkv', 'video', 5.64, 'seeding', 100, 0, 0.11, 1.09, 0],
  ['Fedora Workstation Live 41.iso', 'iso', 2.24, 'paused', 35.8, 0, 0, 0.12, 3],
  ['古典音乐精选 Vol. 3', 'audio', 2.76, 'seeding', 100, 0, 0.18, 2.55, 2],
  ['宇宙时空之旅 Cosmos S01', 'folder', 27.1, 'seeding', 100, 0, 0.23, 0.94, 1],
  ['OpenStreetMap Asia 数据集.tar.gz', 'archive', 21.65, 'waiting', 0, 0, 0, 0, 4],
  ['Spring (2019) Blender Open Movie.mkv', 'video', 2.4, 'seeding', 100, 0, 0.24, 1.17, 0],
  ['设计系统与组件库.pdf', 'book', 0.12, 'seeding', 100, 0, 0.03, 4.22, 4],
  ['Linux Mint 22.1 Cinnamon.iso', 'iso', 2.77, 'paused', 100, 0, 0, 1.32, 3],
  ['海洋星球 Blue Planet II', 'folder', 47.92, 'seeding', 100, 0, 0.39, 3.15, 1],
  ['Jazz Essentials - Live Sessions', 'audio', 3.01, 'paused', 64.5, 0, 0, 0.23, 2],
  ['Tears of Steel 1080p.mp4', 'video', 1.39, 'seeding', 100, 0, 0.21, 1.01, 0],
]

export function makeTasks(): Task[] {
  const now = Math.floor(Date.now() / 1000)
  return samples.map(([name, kind, gb, status, pct, down, up, ratio, index], i) => {
    const size = gb * 1024,
      done = pct === 100 ? size : (size * pct) / 100,
      label = labels[index].name
    return {
      id: i + 1,
      name,
      warning: i === 2 ? { label: 'Tracker 警告', reason: '无法连接到 Tracker' } : undefined,
      kind,
      status,
      size,
      done,
      up,
      down,
      sent: ratio * done,
      downloaded: done,
      added: now - (i + 1) * 86400,
      completed: pct === 100 ? now - (i + 1) * 43200 : undefined,
      activity: now - (down || up ? 0 : (i + 1) * 3600),
      queue: i,
      seeders: 20 + ((i * 821) % 500),
      leechers: (i * 183) % 75,
      label,
      peers: 6 + ((i * 13) % 48),
      tracker: trackers[i % trackers.length],
      directory: '/downloads/' + label,
    }
  })
}

export const percent = (t: Task) =>
  t.size === 0 ? 0 : t.done === t.size ? 100 : Math.min(99.9, Math.round((1000 * t.done) / t.size) / 10)
export const ratio = (t: Task) => t.shareRatio ?? (t.done ? t.sent / t.done : 0)
export function ratioText(t: Task) {
  const value = ratio(t)
  return value === -2 ? '∞' : value < 0 ? '—' : value.toFixed(2)
}
export const remaining = (t: Task) => t.eta ?? (t.down ? Math.ceil((t.size - t.done) / t.down) : Infinity)
export const active = (t: Task) => t.running ?? (t.status === 'downloading' || t.status === 'seeding')
export function sizeText(mb: number) {
  if (mb >= 1024 ** 2) return (mb / 1024 ** 2).toFixed(2) + ' TB'
  if (mb >= 1024) return (mb / 1024).toFixed(2) + ' GB'
  if (mb >= 1) return mb.toFixed(1) + ' MB'
  if (mb >= 1 / 1024) return +(mb * 1024).toFixed(1) + ' KB'
  return Math.round(mb * 1024 ** 2) + ' B'
}
export function rateText(speed: number) {
  if (!speed) return '—'
  return speed < 1 ? Math.max(1, Math.round(speed * 1024)) + ' KB/s' : +speed.toFixed(2) + ' MB/s'
}
export function duration(seconds: number) {
  if (!Number.isFinite(seconds)) return '—'
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((v) => v.toString().padStart(2, '0'))
    .join(':')
}

const nominal = new WeakMap<Task, { down: number; up: number }>()
export function changeState(t: Task, start: boolean) {
  if (start === active(t)) return
  if (!start && !nominal.has(t)) nominal.set(t, { down: t.down, up: t.up })
  const base = nominal.get(t)
  const complete = t.done === t.size
  t.status = !start ? 'paused' : complete ? 'seeding' : 'downloading'
  t.down = start && !complete ? (base?.down ?? 2 + ((7 * t.id) % 67) / 10) : 0
  t.up = start ? (base?.up ?? ((t.id % 8) + 1) / 10) : 0
}

// Transfer rates fluctuate slightly in the demo. Never advance a paused task.
export function advance(tasks: Task[], tick: number) {
  const now = Math.floor(Date.now() / 1000)
  for (const t of tasks) {
    if (!active(t)) continue
    if (transferring(t)) t.activity = now
    t.done = Math.min(t.size, t.done + t.down * 2)
    t.downloaded = t.done
    t.sent += t.up * 2
    if (t.done >= t.size) {
      t.completed ??= now
      t.down = 0
      t.status = 'seeding'
    }
    // Scale the original rates to keep the demo bounded during long sessions.
    const base = nominal.get(t) ?? { down: t.down, up: t.up }
    nominal.set(t, base)
    const jitter = Math.sin(tick * 1.67 + t.id * 0.42)
    if (t.down)
      t.down = base.down * (1 + 0.18 * Math.sin(tick * 0.76) + 0.12 * jitter + 0.08 * Math.cos(tick * 2.3))
    t.up = base.up * (1 + 0.25 * Math.sin(tick * 1.31) + 0.17 * Math.cos(tick * 0.67) + 0.12 * jitter)
  }
}
