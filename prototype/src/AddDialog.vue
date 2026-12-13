<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileUp, X, FolderOpen, Check, ChevronDown } from '@lucide/vue'
import { addSource, normalizeLink, type Source, type AddSettings } from './additions'
import { choices, listMetainfo } from './metainfo'
import { absolute } from './operations'
import { describe, t } from './i18n'
import { useConnection } from './remote'
import DialogShell from './DialogShell.vue'
import FileTree from './FileTree.vue'

defineProps<{ labels: { name: string }[]; directories: Map<string, number> }>()
const emit = defineEmits<{ close: []; success: [text: string] }>()
const { sessionInfo, blocked, capabilities, write } = useConnection()
type Entry = Source & { key: number; file: File; reading: boolean; error: string }
const files = ref<Entry[]>([])
const expanded = ref<number>()
const text = ref('')
const folder = ref('')
const label = ref('')
const seq = ref('')
const start = ref(sessionInfo.value['start-added-torrents'] !== false)
const sending = ref(false)
const stop = ref(false)
const failure = ref('')
const results = ref<{ name: string; text: string; ok: boolean }[]>([])
const finished = ref(false)
const links = computed(() =>
  text.value
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean),
)
const count = computed(() => links.value.length + files.value.length)
const badPath = computed(() => folder.value.trim() && !absolute(folder.value.trim()))
const invalid = computed(() => links.value.findIndex((link) => !normalizeLink(link)))
const disabled = computed(
  () =>
    blocked.value ||
    sending.value ||
    finished.value ||
    !count.value ||
    badPath.value ||
    invalid.value !== -1 ||
    files.value.some((f) => f.reading || (!!f.draft && !f.draft.some((d) => d.wanted))),
)
let key = 0
function append(list: FileList | null) {
  if (sending.value || !list) return
  for (const file of list) files.value.push({ file, key: key++, reading: false, error: '' })
}
function selected(event: Event) {
  const input = event.target as HTMLInputElement
  append(input.files)
  input.value = ''
}
async function preview(entry: Entry) {
  if (expanded.value === entry.key) {
    expanded.value = undefined
    return
  }
  expanded.value = entry.key
  if (entry.files || entry.reading) return
  entry.reading = true
  try {
    const parsed = listMetainfo(new Uint8Array(await entry.file.arrayBuffer()))
    entry.files = parsed
    entry.draft = choices(parsed)
  } catch {
    entry.error = t('无法预览此文件。仍可将原始种子提交给服务端。')
  } finally {
    entry.reading = false
  }
}
async function submit() {
  if (disabled.value) return
  failure.value = ''
  sending.value = true
  const queue: Source[] = [...files.value, ...links.value.map((link) => ({ link }))]
  const opts: AddSettings = {
    start: start.value,
    folder: folder.value.trim(),
    labels: [
      ...new Set(
        label.value
          .split(/[,，]/)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ],
    sequential: seq.value ? seq.value === 'on' : undefined,
  }
  try {
    await write(async (c) => {
      const token = c.SessionId
      for (const [i, source] of queue.entries()) {
        if (stop.value || token !== c.SessionId) break
        const name = source.file?.name || t('链接 {0}', i - files.value.length + 1)
        try {
          const state = await addSource(c, source, opts)
          results.value.push({
            name,
            text: state === 'added' ? t('已添加') : t('任务已存在'),
            ok: state === 'added',
          })
        } catch (e) {
          results.value.push({ name, text: describe(e), ok: false })
          if (!(e instanceof Error) || !['file', 'rejected'].includes(e.message)) break
        }
      }
    })
    if (queue.length === 1 && results.value[0]?.ok) emit('success', t('已添加任务'))
    else finished.value = true
  } catch (e) {
    failure.value = describe(e)
    finished.value = !!results.value.length
  } finally {
    sending.value = false
  }
}
</script>
<template>
  <DialogShell :title="t('添加任务')" :locked="sending" wide @close="emit('close')">
    <p v-if="failure" role="alert" class="validation">{{ failure }}</p>
    <template v-if="!sending && !finished">
      <label class="field"
        >{{ t('磁力链接、哈希或种子网址') }}
        <textarea
          v-model="text"
          rows="2"
          :placeholder="t('每行一个链接，可同时添加本地文件')"
          spellcheck="false"
          autocomplete="off"
        ></textarea>
      </label>
      <p v-if="invalid !== -1" role="alert" class="validation">{{ t('请检查第 {0} 行的链接', invalid + 1) }}</p>
      <label class="drop" @dragover.prevent @drop.prevent="append($event.dataTransfer?.files ?? null)">
        <FileUp :size="19" />{{ t('选择或拖入 .torrent 文件，支持多选') }}
        <input type="file" accept=".torrent,application/x-bittorrent" multiple @change="selected" />
      </label>
      <div v-if="files.length" class="add-files">
        <div v-for="(entry, index) of files" :key="entry.key">
          <div class="line-controls">
            <span class="path" dir="auto">{{ entry.file.name }}</span>
            <div class="spacer"></div>
            <button class="edit-link" :aria-expanded="expanded === entry.key" @click="preview(entry)">
              <FolderOpen :size="15" />{{
                entry.draft
                  ? t('已选 {0} / {1}', entry.draft.filter((d) => d.wanted).length, entry.draft.length)
                  : t('选择文件')
              }}<ChevronDown :size="13" />
            </button>
            <button class="icon" :aria-label="t('移除 {0}', entry.file.name)" @click="files.splice(index, 1)">
              <X :size="15" />
            </button>
          </div>
          <template v-if="expanded === entry.key">
            <p v-if="entry.error" class="validation">{{ entry.error }}</p>
            <p v-if="entry.reading" class="muted">{{ t('正在读取…') }}</p>
            <FileTree v-if="entry.files && entry.draft" v-model="entry.draft" :files="entry.files" />
          </template>
        </div>
      </div>
      <p v-if="links.length" class="notice">{{ t('链接任务要等服务端获取元数据后，才能在详情中选文件。') }}</p>
      <label class="field"
        >{{ t('下载目录') }}
        <input
          v-model="folder"
          :placeholder="String(sessionInfo['download-dir'] || t('服务端默认目录'))"
          list="recent-folders"
          autocomplete="off"
        />
        <datalist id="recent-folders">
          <option v-for="directory in directories.keys()" :key="directory" :value="directory"></option>
        </datalist>
      </label>
      <p class="validation" v-if="badPath">{{ describe(new Error('path')) }}</p>
      <div class="add-options" v-if="capabilities.addLabels || capabilities.sequentialDownload">
        <label v-if="capabilities.addLabels" class="field"
          >{{ t('服务端标签')
          }}<input v-model="label" list="known-labels" :placeholder="t('多个标签用逗号分隔')" autocomplete="off" />
          <datalist id="known-labels">
            <option v-for="item in labels" :key="item.name" :value="item.name"></option>
          </datalist>
        </label>
        <label v-if="capabilities.sequentialDownload" class="field"
          >{{ t('顺序下载') }}
          <select v-model="seq">
            <option value="">
              {{ t('跟随服务端') }} · {{ sessionInfo.sequential_download ? t('开启') : t('关闭') }}
            </option>
            <option value="on">{{ t('开启') }}</option>
            <option value="off">{{ t('关闭') }}</option>
          </select>
        </label>
      </div>
      <label class="choice"><input v-model="start" type="checkbox" />{{ t('添加后立即开始') }}</label>
    </template>
    <template v-else>
      <strong role="status"
        >{{ t('已处理 {0} / {1}', results.length, count) }} ·
        {{ t('新增 {0}', results.filter((r) => r.ok).length) }}</strong
      >
      <progress :value="results.length" :max="count"></progress>
      <p v-if="finished && results.length < count" class="muted">{{ t('已停止，其余任务未提交。') }}</p>
      <ul class="add-results">
        <li v-for="(result, i) of results" :key="i">
          <Check v-if="result.ok" :size="15" class="up" />{{ result.name }} · {{ result.text }}
        </li>
      </ul>
    </template>
    <template #footer>
      <button v-if="sending" class="secondary" :disabled="stop" @click="stop = true">
        {{ t('停止后续添加') }}
      </button>
      <button v-else-if="finished" class="primary" @click="emit('close')">{{ t('完成') }}</button>
      <template v-else>
        <button class="secondary" @click="emit('close')">{{ t('取消') }}</button>
        <button class="primary" type="submit" :disabled="!!disabled" @click="submit">
          {{ count > 1 ? t('添加 {0} 个任务', count) : t('添加任务') }}
        </button>
      </template>
    </template>
  </DialogShell>
</template>
