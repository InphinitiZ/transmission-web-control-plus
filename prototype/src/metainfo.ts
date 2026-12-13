// Read a local .torrent without sending it anywhere. Keep byte strings as
// slices so a multi-megabyte pieces field is never converted to display text.
// Never reorder files: Transmission addresses them by the original array index.
export interface FileEntry {
  name: string
  length: number
  done: number
  wanted: boolean
  priority: number
}
export type FileChoice = Pick<FileEntry, 'wanted' | 'priority'>
type BValue = number | Uint8Array | BValue[] | Map<string, BValue>
const decode = new TextDecoder()

function parse(bytes: Uint8Array) {
  let at = 0,
    objects = 0
  function number(until: number) {
    const start = at
    while (at < bytes.length && bytes[at] !== until && at - start <= 20) at++
    if (bytes[at] !== until) throw Error('file')
    const digits = decode.decode(bytes.subarray(start, at++))
    if (!/^(0|-?[1-9]\d*)$/.test(digits) || !Number.isSafeInteger(Number(digits))) throw Error('file')
    return Number(digits)
  }
  function string() {
    const size = number(58)
    if (size < 0 || size > bytes.length - at) throw Error('file')
    at += size
    return bytes.subarray(at - size, at)
  }
  function value(depth: number): BValue {
    if (depth > 80 || at >= bytes.length || ++objects > 1000000) throw Error('file')
    const marker = bytes[at]
    if (marker >= 48 && marker <= 57) return string()
    at++
    if (marker === 105) return number(101)
    if (marker === 108) {
      const list: BValue[] = []
      while (bytes[at] !== 101) list.push(value(depth + 1))
      at++
      return list
    }
    if (marker !== 100) throw Error('file')
    const entries = new Map<string, BValue>()
    while (bytes[at] !== 101) {
      const key = string()
      // Binary keys (e.g. hashes in v2 piece layers) must remain distinct.
      const name = decode.decode(key)
      if (entries.has(name) && !name.includes('�')) throw Error('file')
      entries.set(name, value(depth + 1))
    }
    at++
    return entries
  }
  const root = value(0)
  if (!(root instanceof Map) || at !== bytes.length) throw Error('file')
  const info = root.get('info')
  if (!(info instanceof Map)) throw Error('file')
  return info as Map<string, BValue>
}

function segment(raw?: BValue) {
  if (!(raw instanceof Uint8Array) || !raw.length) throw Error('file')
  const name = decode.decode(raw)
  if (!name || /^\.{1,2}$/.test(name) || /[\/\\\x00-\x1f]/.test(name)) throw Error('file')
  return name
}
export function listMetainfo(bytes: Uint8Array): FileEntry[] {
  const info = parse(bytes)
  const root = segment(info.get('name.utf-8') ?? info.get('name'))
  function entry(name: string, length?: BValue): FileEntry {
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) throw Error('file')
    return { name, length, done: 0, priority: 0, wanted: true }
  }
  const list = info.get('files')
  if (list === undefined) return [entry(root, info.get('length'))]
  if (!Array.isArray(list) || !list.length) throw Error('file')
  return list.map((file) => {
    if (!(file instanceof Map)) throw Error('file')
    const path = file.get('path.utf-8') ?? file.get('path')
    if (!Array.isArray(path) || !path.length) throw Error('file')
    return entry(root + '/' + path.map(segment).join('/'), file.get('length'))
  })
}

export function choices(files: FileEntry[]): FileChoice[] {
  return files.map(({ wanted, priority }) => ({ wanted, priority }))
}

// An empty array for any of these keys means "all files". Omit empty keys.
export function filePatch(base: FileEntry[], draft: FileChoice[]) {
  if (!base.length || draft.length !== base.length) throw Error('changed')
  if (!draft.some((f) => f.wanted)) throw Error('empty')
  const patch: Record<string, number[]> = {}
  const add = (key: string, index: number) => (patch[key] ??= []).push(index)
  for (const [i, choice] of draft.entries()) {
    if (typeof choice.wanted !== 'boolean' || ![-1, 0, 1].includes(choice.priority)) throw Error('invalid')
    if (choice.wanted !== base[i].wanted) add(choice.wanted ? 'files-wanted' : 'files-unwanted', i)
    if (choice.priority !== base[i].priority)
      add(['priority-low', 'priority-normal', 'priority-high'][choice.priority + 1], i)
  }
  return patch
}
