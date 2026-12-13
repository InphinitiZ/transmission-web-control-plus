import type { Client, Params } from './client'
import { absolute } from './operations'

type Section = 'downloads' | 'speed' | 'seeding' | 'network'
type Kind = 'toggle' | 'number' | 'folder' | 'choice' | 'time' | 'days'
export type Field = {
  section: Section
  key: string
  label: string
  kind: Kind
  min?: number
  max?: number
  step?: number
  requires?: string
  unless?: string
  options?: Record<string, string>
}
const toggle = (section: Section, key: string, label: string): Field => ({ section, key, label, kind: 'toggle' })
function num(
  section: Section,
  key: string,
  label: string,
  requires?: string,
  min = 1,
  max = 2147483,
  step = 1,
): Field {
  return { section, key, label, kind: 'number', min, max, step, requires }
}
export const controls: Field[] = [
  { section: 'downloads', key: 'download-dir', label: '默认下载目录', kind: 'folder' },
  toggle('downloads', 'incomplete-dir-enabled', '未完成的任务使用临时目录'),
  {
    section: 'downloads',
    key: 'incomplete-dir',
    label: '临时目录',
    kind: 'folder',
    requires: 'incomplete-dir-enabled',
  },
  toggle('downloads', 'rename-partial-files', '未完成的文件添加 .part 后缀'),
  toggle('downloads', 'start-added-torrents', '新任务默认立即开始'),
  toggle('downloads', 'sequential_download', '默认顺序下载'),
  num('downloads', 'cache-size-mb', '磁盘缓存 (MiB)', undefined, 0),
  toggle('downloads', 'download-queue-enabled', '限制同时下载的任务数'),
  num('downloads', 'download-queue-size', '同时下载数', 'download-queue-enabled'),
  toggle('downloads', 'queue-stalled-enabled', '排队时忽略停滞的任务'),
  num('downloads', 'queue-stalled-minutes', '停滞时间（分钟）', 'queue-stalled-enabled'),
  toggle('speed', 'speed-limit-down-enabled', '限制全局下载速度'),
  num('speed', 'speed-limit-down', '下载上限 (kB/s)', 'speed-limit-down-enabled'),
  toggle('speed', 'speed-limit-up-enabled', '限制全局上传速度'),
  num('speed', 'speed-limit-up', '上传上限 (kB/s)', 'speed-limit-up-enabled'),
  toggle('speed', 'alt-speed-enabled', '启用备用限速'),
  num('speed', 'alt-speed-down', '备用下载上限 (kB/s)'),
  num('speed', 'alt-speed-up', '备用上传上限 (kB/s)'),
  toggle('speed', 'alt-speed-time-enabled', '按服务端时间切换备用限速'),
  {
    section: 'speed',
    key: 'alt-speed-time-begin',
    label: '开始时间',
    kind: 'time',
    requires: 'alt-speed-time-enabled',
  },
  {
    section: 'speed',
    key: 'alt-speed-time-end',
    label: '结束时间',
    kind: 'time',
    requires: 'alt-speed-time-enabled',
  },
  {
    section: 'speed',
    key: 'alt-speed-time-day',
    label: '重复日期',
    kind: 'days',
    requires: 'alt-speed-time-enabled',
  },
  toggle('seeding', 'seedRatioLimited', '达到分享率后停止做种'),
  num('seeding', 'seedRatioLimit', '目标分享率', 'seedRatioLimited', 0, 100000, 0.01),
  toggle('seeding', 'idle-seeding-limit-enabled', '空闲一段时间后停止做种'),
  num('seeding', 'idle-seeding-limit', '空闲时间（分钟）', 'idle-seeding-limit-enabled'),
  toggle('seeding', 'seed-queue-enabled', '限制同时做种的任务数'),
  num('seeding', 'seed-queue-size', '同时做种数', 'seed-queue-enabled'),
  toggle('network', 'peer-port-random-on-start', '启动时随机选择端口'),
  { ...num('network', 'peer-port', '监听端口', undefined, 1, 65535), unless: 'peer-port-random-on-start' },
  toggle('network', 'port-forwarding-enabled', '自动映射端口'),
  num('network', 'peer-limit-global', '全局连接数', undefined, 1, 65535),
  num('network', 'peer-limit-per-torrent', '每个任务的连接数', undefined, 1, 65535),
  {
    section: 'network',
    key: 'encryption',
    kind: 'choice',
    label: '连接加密',
    options: { tolerated: '允许加密', preferred: '优先加密', required: '强制加密' },
  },
  {
    section: 'network',
    key: 'preferred_transports',
    kind: 'choice',
    label: '传输协议',
    options: { 'tcp,utp': '优先 TCP', 'utp,tcp': '优先 µTP', tcp: '仅 TCP', utp: '仅 µTP' },
  },
  toggle('network', 'utp-enabled', '启用 µTP'),
  toggle('network', 'dht-enabled', 'DHT 分布式哈希表'),
  toggle('network', 'pex-enabled', 'PEX 节点交换'),
  toggle('network', 'lpd-enabled', '发现局域网节点'),
  toggle('network', 'blocklist-enabled', '启用 IP 屏蔽列表'),
]
export function available(session: Params, caps: Record<string, boolean>) {
  return controls.filter(({ key }) => {
    if (!Object.hasOwn(session, key)) return false
    if (key === 'preferred_transports') return caps.transportPreferences
    if (key === 'sequential_download') return caps.sequentialDownload
    if (key === 'utp-enabled') return !caps.portByProtocol
    return true
  })
}
export function inactive(f: Field, draft: Params) {
  return Boolean((f.requires && !draft[f.requires]) || (f.unless && draft[f.unless]))
}
export function valid(f: Field, v: unknown) {
  if (f.kind === 'toggle') return typeof v === 'boolean'
  if (f.kind === 'folder') return typeof v === 'string' && absolute(v)
  if (f.kind === 'choice')
    return (
      (f.key === 'preferred_transports' ? Array.isArray(v) : typeof v === 'string') &&
      Object.hasOwn(f.options!, String(v))
    )
  if (typeof v !== 'number' || !Number.isFinite(v)) return false
  if (f.kind === 'time') return Number.isInteger(v) && v >= 0 && v < 1440
  if (f.kind === 'days') return Number.isInteger(v) && v > 0 && v <= 127
  return v >= f.min! && v <= f.max! && Math.abs(Math.round(v / f.step!) - v / f.step!) < 0.00001
}
export function displayTime(minutes: number) {
  if (!Number.isInteger(minutes)) return ''
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export function changes(fields: Field[], base: Params, draft: Params) {
  return fields.filter((f) => !inactive(f, draft) && !same(base[f.key], draft[f.key]))
}
export async function saveConfiguration(c: Client, initial: Params, draft: Params) {
  const fields = available(initial, c.rpcCapabilities(initial))
  const edits = changes(fields, initial, draft)
  if (!edits.length) throw Error('unchanged')
  const current = await c.rpc('session-get')
  const supported = available(current, c.rpcCapabilities(current))
  const patch: Params = {}
  for (const field of edits) {
    const { key, requires, unless } = field
    if (!valid(field, draft[key])) throw Error('invalid')
    if (!supported.includes(field) || [key, requires, unless].some((k) => k && !same(initial[k], current[k])))
      throw Error('changed')
    patch[key] = draft[key]
  }
  // Enabling a dependent setting must not accept invalid or concurrently
  // edited companion values just because they were not in the change set.
  for (const field of fields) {
    const { key, requires, unless } = field
    if (inactive(field, draft) || ![requires, unless].some((k) => k && Object.hasOwn(patch, k))) continue
    if (!valid(field, draft[key])) throw Error('invalid')
    if (!same(current[key], initial[key])) throw Error('changed')
  }
  const saved = await c.saveSession(patch, initial.sequential_download, initial)
  if (edits.some(({ key }) => !same(saved[key], patch[key]))) throw Error('unverified')
  return saved
}
