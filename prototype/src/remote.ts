import { computed, ref, shallowRef, inject, provide, type InjectionKey } from 'vue'
import { preference } from './preferences'
import { t as tr } from './i18n'
import { warningFor } from './warnings'
import type { Task, Kind, Status } from './tasks'

// Only the packaged modern.html has this marker. Never replace a failed
// connection with a simulated library, or connect the independent demo.
export const release = document.documentElement.dataset.live || ''
export const online = Boolean(release)
export const classic =
  new URLSearchParams(location.search).get('from') === 'mobile' ? 'index.mobile.html' : 'index.html'

import { client, validHash, type Client, type Row, type Limits, type Params } from './client'

const mib = 1024 ** 2
const fields = [
  'sizeWhenDone',
  'eta',
  'peersConnected',
  'downloadLimit',
  'downloadLimited',
  'uploadLimit',
  'uploadLimited',
]
const statuses: Status[] = ['paused', 'waiting', 'checking', 'waiting', 'downloading', 'waiting', 'seeding']
const kinds: Record<string, Kind> = {
  iso: 'iso',
  mkv: 'video',
  mp4: 'video',
  avi: 'video',
  mp3: 'audio',
  flac: 'audio',
  zip: 'archive',
  rar: 'archive',
  gz: 'archive',
  pdf: 'book',
}

function task(item: Row): Task {
  if (
    !validHash(item.hashString) ||
    !statuses[item.status] ||
    !Array.isArray(item.trackerStats) ||
    !Number.isFinite(item.leftUntilDone) ||
    !Number.isFinite(item.uploadedEver) ||
    !Number.isFinite(item.peersConnected) ||
    typeof item.downloadDir !== 'string' ||
    item.serverLabels === null ||
    !Number.isFinite(item.rateDownload) ||
    !Number.isFinite(item.rateUpload)
  )
    throw Error('invalid')
  const size = item.sizeWhenDone ?? item.totalSize
  const sites = new Set<string>()
  let seeders: number | undefined, leechers: number | undefined
  for (const stat of item.trackerStats) {
    const host = stat.host.split(/[/?#]/, 1)[0]
    if (host) sites.add(host)
    // Negative counts mean the tracker hasn't supplied a scrape result.
    if (Number.isInteger(stat.seederCount) && stat.seederCount >= 0) seeders = (seeders ?? 0) + stat.seederCount
    if (Number.isInteger(stat.leecherCount) && stat.leecherCount >= 0)
      leechers = (leechers ?? 0) + stat.leecherCount
  }
  const hosts = [...sites]
  const labels = item.serverLabels || []
  const ext = item.name.split('.').pop()!.toLowerCase()
  const { downloadLimit, downloadLimited, uploadLimit, uploadLimited } = item
  return {
    id: item.id,
    hash: item.hashString,
    name: item.name,
    kind: Object.hasOwn(kinds, ext) ? kinds[ext] : 'folder',
    size: size / mib,
    done: Math.max(0, size - item.leftUntilDone) / mib,
    down: item.rateDownload / mib,
    up: item.rateUpload / mib,
    sent: item.uploadedEver / mib,
    downloaded: item.downloadedEver / mib,
    added: item.addedDate,
    completed: item.doneDate,
    activity: item.activityDate,
    queue: item.queuePosition,
    seeders,
    leechers,
    status: item.error >= 2 ? 'error' : statuses[item.status],
    warning: warningFor(item),
    running: item.status !== 0,
    sequential: item.sequential_download,
    group: item.group,
    verified: item.recheckProgress,
    peers: item.peersConnected,
    labels,
    label: labels[0] || '',
    hosts,
    tracker: hosts[0] || '',
    directory: item.downloadDir,
    shareRatio: item.uploadRatio,
    eta: item.eta < 0 ? Infinity : item.eta,
    speed: { downloadLimit, downloadLimited, uploadLimit, uploadLimited },
  }
}

export type LimitsChange = Partial<Limits>
export type Addition = { source: string; file?: File; start: boolean; label: string }

export function useRemote() {
  const auto = preference('auto', true, (v) => typeof v === 'boolean')
  const sessionInfo = shallowRef<Params>({})
  const capabilities = shallowRef<Record<string, boolean>>({})
  const tasks = shallowRef<Task[]>([])
  const error = ref(''),
    version = ref(''),
    protocol = ref(''),
    free = ref<number>()
  const busy = ref(false),
    reading = ref(false),
    hasLabels = ref(false),
    addLabels = ref(false)
  let lastFull = 0,
    lastStats = 0,
    token = '',
    lastDefaults: unknown,
    previousSize = 0
  let current: Promise<void> | undefined
  let byId = new Map<number, Task>()

  async function read(c: Client, force: boolean) {
    if (!c.isInitialized)
      await new Promise<void>((resolve, reject) =>
        c.init({ islocal: true }, resolve, (code) => reject(Error(code))),
      )
    const session = await c.rpc('session-get')
    const stats = await c.rpc<{ torrentCount: number }>('session-stats')
    if (!Number.isInteger(session['rpc-version']) || !Number.isInteger(stats.torrentCount)) throw Error('invalid')
    c.capabilities = c.rpcCapabilities(session)
    const now = Date.now()
    const renew =
      force ||
      !lastFull ||
      token !== c.SessionId ||
      now - lastStats >= 120000 ||
      stats.torrentCount !== byId.size ||
      session['default-trackers'] !== lastDefaults
    const before = c.SessionId
    const result = await c.torrents.readRows(null, fields, renew || now - lastFull >= 60000, !renew)
    if (before !== c.SessionId) throw Error('renewed')
    if (!result.removed.every(Number.isInteger)) throw Error('invalid')
    const converted = result.rows.map(task)
    if (result.full || converted.length || result.removed.length) {
      const raw = result.full ? {} : c.torrents.all!
      if (result.full) byId = new Map()
      for (let i = 0; i < converted.length; i++) {
        const entry = converted[i]
        byId.set(entry.id, entry)
        const row = result.rows[i]
        // The shared tracker cache rechecks rows marked with a derived warning.
        if (entry.warning && !row.error) row.warning = entry.warning.label
        raw[entry.id] = row
      }
      for (const id of result.removed) {
        byId.delete(id)
        delete raw[id]
      }
      c.torrents.all = raw
      tasks.value = Array.from(byId.values())
    }
    if (result.full) lastFull = now
    if (renew) lastStats = now
    token = c.SessionId
    sessionInfo.value = session
    capabilities.value = c.capabilities
    lastDefaults = session['default-trackers']
    hasLabels.value = c.capabilities.labels
    addLabels.value = c.capabilities.addLabels
    version.value = String(session.version).split(' ')[0]
    protocol.value = c.jsonRpc ? 'JSON-RPC 2.0' : 'RPC ' + session['rpc-version']
    if (force || now - previousSize > 60000) {
      previousSize = now
      try {
        const data =
          Number(session['rpc-version']) >= 15
            ? await c.rpc('free-space', { path: session['download-dir'] })
            : null
        const bytes = data ? data['size-bytes'] : session['download-dir-free-space']
        free.value = typeof bytes === 'number' && bytes >= 0 ? bytes / mib : undefined
      } catch {
        free.value = undefined
      }
    }
  }
  function refresh(force = false): Promise<void> {
    if (current) return current
    if (!client) {
      error.value = '界面资源未加载，请刷新或切换到经典界面'
      return Promise.resolve()
    }
    reading.value = true
    current = read(client, force)
      .then(() => {
        error.value = ''
      })
      .catch((e) => {
        lastFull = 0
        if (client) client.isInitialized = false
        error.value =
          e.message === 'auth'
            ? '访问被拒绝，请检查 Transmission 登录状态'
            : e.message === 'invalid'
              ? '服务端响应无效，已保留上次列表'
              : '连接中断，已保留上次列表'
      })
      .finally(() => {
        reading.value = false
        current = undefined
      })
    return current
  }
  async function write<T>(operation: (c: Client) => Promise<T>) {
    if (!client || busy.value) throw Error('busy')
    busy.value = true
    try {
      await current
      if (error.value || !token || token !== client.SessionId) throw Error('changed')
      return await operation(client)
    } finally {
      await refresh(true)
      busy.value = false
    }
  }

  async function apply(
    action: 'start' | 'pause' | 'delete' | 'verify' | 'limits' | 'label',
    targets: Task[],
    args: LimitsChange = {},
    label = '',
    remove = false,
  ) {
    return write(async (c) => {
      const ids = targets.map((t) => t.hash)
      if (
        !ids.length ||
        !ids.every(validHash) ||
        new Set(ids).size !== ids.length ||
        targets.some((t) => byId.get(t.id)?.hash !== t.hash)
      )
        throw Error('changed')
      if (action === 'label') {
        if (!label || !c.capabilities.labels) throw Error('changed')
        const results = await c.torrents.changeServerLabels(
          targets.map((t) => ({ hashString: t.hash!, labels: t.labels! })),
          remove ? 'remove' : 'add',
          label,
        )
        const count = results.filter((r) => r === 'saved' || r === 'unchanged').length
        return count === ids.length
          ? tr('已核对 {0} 个任务的标签', count)
          : tr('已核对 {0} / {1} 个任务', count, ids.length) + tr('，其余任务已变化或写入失败')
      }
      if (action === 'limits') {
        if (!Object.keys(args).length) throw Error('invalid')
        const keys = Object.keys(args) as (keyof Limits)[]
        const check = async () => {
          const { torrents } = await c.rpc<{ torrents: (Limits & { hashString: string })[] }>('torrent-get', {
            ids,
            fields: ['hashString', ...keys],
          })
          return new Map(torrents.map((t) => [t.hashString, t]))
        }
        const before = await check()
        if (
          targets.some((t) => !before.has(t.hash!) || keys.some((k) => t.speed?.[k] !== before.get(t.hash!)![k]))
        )
          throw Error('changed')
        await c.rpc('torrent-set', { ids, ...args })
        const after = await check()
        if (ids.some((hash) => keys.some((k) => after.get(hash)?.[k] !== args[k]))) throw Error('unverified')
        return tr('已保存并核对限速')
      }
      const method = {
        start: 'torrent-start',
        pause: 'torrent-stop',
        delete: 'torrent-remove',
        verify: 'torrent-verify',
      }[action]
      await c.rpc(method, action === 'delete' ? { ids, 'delete-local-data': false } : { ids })
      return tr(
        {
          start: '已请求启动 {0} 个任务',
          pause: '已请求暂停 {0} 个任务',
          delete: '已移除 {0} 个任务',
          verify: '已请求校验 {0} 个任务',
        }[action],
        ids.length,
      )
    })
  }
  const blocked = computed(() => online && (busy.value || !!error.value || !version.value))
  const remote = {
    auto,
    blocked,
    tasks,
    error,
    version,
    protocol,
    free,
    busy,
    reading,
    hasLabels,
    addLabels,
    refresh,
    apply,
    sessionInfo,
    capabilities,
    write,
  }
  provide(remoteKey, remote)
  return remote
}
const remoteKey: InjectionKey<ReturnType<typeof useRemote>> = Symbol('remote')
export function useConnection() {
  const connection = inject(remoteKey)
  if (!connection) throw Error('offline')
  return connection
}
