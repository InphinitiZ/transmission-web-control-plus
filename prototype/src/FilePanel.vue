<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import { describe, t } from './i18n'
import FileTree from './FileTree.vue'
import RenameDialog from './RenameDialog.vue'
import { readFiles, readProgress, saveFiles } from './operations'
import { choices, type FileChoice } from './metainfo'
import { useResource } from './resource'
import { useConnection } from './remote'
import type { Task } from './tasks'
const props = defineProps<{ task: Task }>()
const hash = props.task.hash!
const { blocked, busy, write } = useConnection()
const { data: files, loading, error, reload } = useResource(() => readFiles(hash))
// A light stats request tracks progress without resetting the user's selections.
const sampled = ref(props.task.done)
const { data: progress, error: progressError } = useResource(
  async () => {
    const base = files.value!
    const done = props.task.done
    const bytes = await readProgress(hash, base.length)
    if (files.value === base) sampled.value = done
    return { base, bytes }
  },
  5000,
  () => !!files.value && !loading.value && sampled.value !== props.task.done,
)
const draft = ref<FileChoice[]>([])
const rename = ref('')
const saved = ref(false)
const dirty = computed(
  () =>
    !!files.value?.some((f, i) => f.priority !== draft.value[i]?.priority || f.wanted !== draft.value[i]?.wanted),
)
defineExpose({ dirty })
watch(
  files,
  (files) => {
    if (files) {
      sampled.value = props.task.done
      progressError.value = ''
      draft.value = choices(files)
    }
  },
  { flush: 'sync' },
)
watch(dirty, (v) => {
  if (v) saved.value = false
})
async function submit() {
  if (!files.value || blocked.value || loading.value || !dirty.value) return
  const base = files.value
  error.value = ''
  try {
    files.value = await write((c) => saveFiles(c, hash, base, draft.value))
    saved.value = true
  } catch (e) {
    error.value = describe(e)
  }
}
function reset() {
  saved.value = false
  if (files.value) draft.value = choices(files.value)
  void reload()
}
function renamed() {
  rename.value = ''
  reset()
}
</script>
<template>
  <div class="detail-stack files-panel">
    <div class="line-controls">
      <h3>{{ t('文件选择') }}</h3>
      <div class="spacer"></div>
      <button class="edit-link" :disabled="busy || loading" @click="reset">
        <RefreshCw :size="14" />{{ dirty ? t('撤销修改') : t('刷新') }}
      </button>
    </div>
    <p v-if="loading && !files" class="muted">{{ t('正在读取…') }}</p>
    <FileTree
      v-if="files"
      v-model="draft"
      :files="files"
      :progress="progress?.base === files ? progress.bytes : undefined"
      :disabled="busy || loading"
      rename
      :rename-blocked="dirty"
      @rename="rename = $event"
    />
    <div class="detail-save" v-if="dirty || saved || error || progressError">
      <p role="alert" v-if="error || progressError" class="validation">{{ error || progressError }}</p>
      <p role="status" v-else-if="saved" class="up">{{ t('已保存并核对文件设置') }}</p>
      <p v-else class="muted">{{ t('先保存文件修改，再重命名。') }}</p>
      <button
        v-if="dirty"
        class="primary"
        :disabled="blocked || loading || !draft.some((f) => f.wanted)"
        @click="submit"
      >
        {{ t('保存文件设置') }}
      </button>
    </div>
    <RenameDialog v-if="rename" :task="task" :path="rename" @close="rename = ''" @saved="renamed" />
  </div>
</template>
