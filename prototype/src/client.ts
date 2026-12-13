// Typed contracts for the shared Transmission modules loaded by scripts/build.mjs.
// Their methods negotiate both RPC generations and perform server-side readbacks.
import type { Task } from './tasks'
export type Params = Record<string, unknown>
export type Limits = NonNullable<Task['speed']>
export type Row = Limits & {
  id: number
  hashString: string
  name: string
  status: number
  totalSize: number
  sizeWhenDone: number
  leftUntilDone: number
  recheckProgress: number
  downloadDir: string
  serverLabels?: string[] | null
  eta: number
  rateDownload: number
  rateUpload: number
  uploadedEver: number
  downloadedEver: number
  addedDate: number
  doneDate: number
  activityDate: number
  queuePosition: number
  uploadRatio: number
  peersConnected: number
  error: number
  errorString?: string
  warning?: string
  trackerStats: {
    host: string
    announceState: number
    hasAnnounced?: boolean
    lastAnnounceSucceeded: boolean
    lastAnnounceTimedOut?: boolean
    lastAnnounceResult?: string
    seederCount: number
    leecherCount: number
  }[]
  sequential_download?: boolean
  group?: string
}
export type PieceMap = {
  paused: boolean
  owned: number
  available: number
  absent: number
  availability: number[]
  blocks: { start: number; end: number; owned: number; available: number; absent: number }[]
  filesAt: null | ((index: number) => { name: string; skipped: boolean }[])
}
export type Tiers = { hash: string; name: string; private: boolean; tiers: string[][] }
export type TierPlan = {
  before: string[][]
  after: string[][]
  privateAdd: boolean
  clear: boolean
  apply(consent: boolean): Promise<'saved' | 'reordered'>
}
export type Match = { id: number; name: string; isPrivate: boolean }
export type BatchResult = Match & { status: 'success' | 'skipped' | 'failed'; reason: string }
export type Replacement = {
  matches: Match[]
  apply(progress: (count: number) => void, consent: boolean): Promise<BatchResult[]>
}
export type Member = { hashString: string; name: string; group: string }
export type Sequence = { hashString: string; name: string; sequential_download: boolean }
export type Group = {
  name: string
  honorsSessionLimits: boolean
  'speed-limit-up-enabled': boolean
  'speed-limit-down-enabled': boolean
  'speed-limit-up': number
  'speed-limit-down': number
}
export type Ports = { port: number; results: { family: 'ipv4' | 'ipv6' | null; status: string }[] }
export type Client = {
  SessionId: string
  isInitialized: boolean
  jsonRpc: boolean
  capabilities: Record<string, boolean>
  rpcCapabilities(session: Params): Record<string, boolean>
  init(config: Params, ready: () => void, fail: (code: string) => void): void
  rpc<T extends object = Params>(method: string, args?: Params): Promise<T>
  addOptions(labels: string[], sequential?: boolean): Params
  saveSession(patch: Params, previousSequential: unknown, previous: Params): Promise<Params>
  inspector: { read<T>(hash: string, fields: string[]): Promise<T & { name: string; hashString: string }> }
  pieces: { read(hash: string): Promise<PieceMap> }
  network: { testPorts(choice: string, onStart?: (port: number) => void, dual?: boolean): Promise<Ports> }
  trackerTiers: {
    read(hash: string): Promise<Tiers>
    plan(initial: Tiers, draft: string[][]): TierPlan
    validate(draft: string[][]): void
    mask(value: string): string
    redact(value: string): string
  }
  bandwidth: {
    readGroups(): Promise<Map<string, Group>>
    saveGroup(previous: Group | undefined, draft: Group): Promise<Group>
    readMembers(hashes: string[]): Promise<Member[]>
    moveMembers(preview: Member[], target: Group | null): Promise<string[]>
  }
  torrents: {
    all: Record<number, Row> | null
    readRows(
      ids: null,
      fields: string[],
      full: boolean,
      reuse: boolean,
    ): Promise<{ rows: Row[]; removed: number[]; full: boolean }>
    changeServerLabels(
      preview: { hashString: string; labels: string[] }[],
      action: string,
      label: string,
      options?: { signal: AbortSignal; onProgress: (n: number) => void },
    ): Promise<string[]>
    readSelection(hashes: string[], field: 'sequential_download'): Promise<Sequence[]>
    updateSelection(preview: Sequence[], field: 'sequential_download', value: boolean): Promise<string[]>
    previewTrackerReplacement(oldUrl: string, newUrl: string, rpc: number, hashes?: string[]): Promise<Replacement>
  }
}
export const client = (window as Window & { transmission?: Client }).transmission
export function api() {
  if (!client?.isInitialized) throw Error('offline')
  return client
}
export const validHash = (hash: unknown): hash is string =>
  typeof hash === 'string' && /^[a-f0-9]{40}$/i.test(hash)
export function identities(targets: Task[]) {
  const ids = targets.map((t) => t.hash)
  if (!ids.length || !ids.every(validHash) || new Set(ids).size !== ids.length) throw Error('invalid')
  return ids
}
