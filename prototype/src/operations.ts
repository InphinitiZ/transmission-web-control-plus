import { api, validHash, type Client } from './client'
import { filePatch, type FileChoice, type FileEntry } from './metainfo'
import type { Task } from './tasks'

export function absolute(path: string) {
  return (
    /^(?:\/|[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/.test(path) &&
    !/[\x00-\x1f\x7f]/.test(path) &&
    !/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(path)
  )
}
export function validName(name: string) {
  return !!name.trim() && !/^\.{1,2}$/.test(name) && !/[\\/\x00-\x1f\x7f]/.test(name)
}

type FileRow = {
  metadataPercentComplete: number
  files: { name: string; length: number }[]
  fileStats: { wanted: boolean; priority: number; bytesCompleted: number }[]
}
export async function readProgress(hash: string, count: number) {
  const { fileStats } = await api().inspector.read<Pick<FileRow, 'fileStats'>>(hash, ['fileStats'])
  if (!Array.isArray(fileStats) || fileStats.length !== count) throw Error('changed')
  return fileStats.map((stat) => {
    if (!Number.isSafeInteger(stat?.bytesCompleted) || stat.bytesCompleted < 0) throw Error('invalid')
    return stat.bytesCompleted
  })
}
export async function readFiles(hash: string): Promise<FileEntry[]> {
  const row = await api().inspector.read<FileRow>(hash, ['files', 'fileStats', 'metadataPercentComplete'])
  if (row.metadataPercentComplete !== 1) throw Error('metadata')
  if (
    !Array.isArray(row.files) ||
    !row.files.length ||
    !Array.isArray(row.fileStats) ||
    row.fileStats.length !== row.files.length
  )
    throw Error('invalid')
  return row.files.map(({ name, length }, i) => {
    const { wanted, priority, bytesCompleted: done } = row.fileStats[i]
    if (
      !name ||
      typeof name !== 'string' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      typeof wanted !== 'boolean' ||
      ![-1, 0, 1].includes(priority) ||
      !Number.isSafeInteger(done) ||
      done < 0
    )
      throw Error('invalid')
    return { name, length, done, wanted, priority }
  })
}

async function sendOnce(c: Client, method: string, args: Record<string, unknown>) {
  try {
    await c.rpc(method, args)
  } catch (e) {
    if (!(e instanceof Error) || !['invalid', 'offline'].includes(e.message)) throw e
    // A response can be lost after a successful write. Only the readback can confirm it.
  }
}
export async function saveFiles(c: Client, hash: string, base: FileEntry[], draft: FileChoice[]) {
  const patch = filePatch(base, draft)
  if (!Object.keys(patch).length) throw Error('unchanged')
  const same = (current: FileEntry[], expected: FileChoice[]) =>
    current.length === base.length &&
    current.every(
      (f, i) =>
        f.name === base[i].name &&
        f.length === base[i].length &&
        f.wanted === expected[i].wanted &&
        f.priority === expected[i].priority,
    )
  if (!same(await readFiles(hash), base)) throw Error('changed')
  await sendOnce(c, 'torrent-set', { ids: [hash], ...patch })
  const saved = await readFiles(hash)
  if (!same(saved, draft)) throw Error('unverified')
  return saved
}

export async function renamePath(c: Client, task: Task, path: string, name: string) {
  if (!validName(name)) throw Error('name')
  const hash = task.hash
  if (!validHash(hash)) throw Error('invalid')
  const base = await readFiles(hash)
  const parent = path.slice(0, path.lastIndexOf('/') + 1)
  const dest = parent + name
  const under = (file: string, prefix: string) => file === prefix || file.startsWith(prefix + '/')
  if (dest === path) throw Error('unchanged')
  if (
    !path.split('/').every(validName) ||
    !base.some((f) => under(f.name, path)) ||
    base.some((f) => under(f.name, dest))
  )
    throw Error('changed')
  await sendOnce(c, 'torrent-rename-path', { ids: [hash], path, name })
  const next = await readFiles(hash)
  if (
    next.length !== base.length ||
    base.some(({ name: file }, i) => next[i].name !== (under(file, path) ? dest + file.slice(path.length) : file))
  )
    throw Error('unverified')
}

export async function changeLocation(c: Client, task: Task, location: string, move: boolean) {
  if (!absolute(location)) throw Error('path')
  const hash = task.hash
  if (!validHash(hash) || typeof move !== 'boolean') throw Error('invalid')
  const read = () => c.inspector.read<{ downloadDir: string }>(hash, ['downloadDir'])
  const row = await read()
  if (row.downloadDir !== task.directory || row.name !== task.name) throw Error('changed')
  if (location === row.downloadDir) throw Error('unchanged')
  await sendOnce(c, 'torrent-set-location', { ids: [hash], location, move })
  // A large directory move may run asynchronously. Never resubmit it.
  for (const delay of [0, 250, 750, 1500]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    if ((await read()).downloadDir === location) return
  }
  throw Error('unverified')
}
