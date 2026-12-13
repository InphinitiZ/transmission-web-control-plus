import type { Client, Params } from './client'
import { validHash } from './client'
import { filePatch, type FileEntry, type FileChoice } from './metainfo'
import { absolute, readFiles } from './operations'

export type Source = { file?: File; link?: string; files?: FileEntry[]; draft?: FileChoice[] }
export type AddSettings = { start: boolean; folder: string; labels: string[]; sequential?: boolean }
export function normalizeLink(text: string) {
  if (/^[a-f0-9]{40}$/i.test(text)) return 'magnet:?xt=urn:btih:' + text
  if (!/^(magnet:\?|https?:\/\/)/i.test(text)) return ''
  try {
    const parsed = new URL(text)
    if (parsed.protocol === 'magnet:' && !parsed.searchParams.get('xt')) return ''
    return text
  } catch {
    return ''
  }
}

function base64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = () => reject(Error('file'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}

export async function addSource(c: Client, source: Source, options: AddSettings) {
  const { folder, labels, sequential, start } = options
  if (folder && !absolute(folder)) throw Error('path')
  if (
    (sequential !== undefined && !c.capabilities.sequentialDownload) ||
    (labels.length && !c.capabilities.addLabels)
  )
    throw Error('unsupported')
  const args: Params = { paused: !start, ...c.addOptions(labels, sequential) }
  if (folder) args['download-dir'] = folder
  if (source.file) {
    if (source.files && source.draft) Object.assign(args, filePatch(source.files, source.draft))
    args.metainfo = await base64(source.file)
  } else {
    const filename = normalizeLink(source.link || '')
    if (!filename) throw Error('file')
    args.filename = filename
  }
  const reply = await c.rpc('torrent-add', args)
  if (reply['torrent-duplicate']) return 'duplicate'
  const added = reply['torrent-added'] as { hashString?: unknown }
  if (!validHash(added?.hashString)) throw Error('unverified')
  if (source.draft) {
    const draft = source.draft
    const files = await readFiles(added.hashString)
    if (
      files.length !== draft.length ||
      files.some((file, i) => file.priority !== draft[i].priority || file.wanted !== draft[i].wanted)
    )
      throw Error('unverified')
  }
  return 'added'
}
