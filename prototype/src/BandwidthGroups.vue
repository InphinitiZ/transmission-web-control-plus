<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Plus, RefreshCw } from '@lucide/vue'
import { api, type Group } from './client'
import { t, describe } from './i18n'
import { useResource } from './resource'
import { useConnection } from './remote'

const { busy, blocked, tasks, write } = useConnection()
const { data, loading, error, reload } = useResource(() => api().bandwidth.readGroups())
const counts = computed(() => {
  const counts = new Map<string, number>()
  for (const task of tasks.value) if (task.group) counts.set(task.group, (counts.get(task.group) || 0) + 1)
  return counts
})
const empty: Group = {
  name: '',
  honorsSessionLimits: true,
  'speed-limit-up-enabled': false,
  'speed-limit-down-enabled': false,
  'speed-limit-up': 100,
  'speed-limit-down': 100,
}
const selected = ref('')
const draft = ref<Group>({ ...empty })
const current = computed(() => data.value?.get(selected.value))
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(current.value || empty))
defineExpose({ dirty })
const status = ref('')
const directions = [
  {
    rate: 'speed-limit-down',
    enabled: 'speed-limit-down-enabled',
    title: '限制分组下载速度',
    label: '分组下载上限 (kB/s)',
  },
  {
    rate: 'speed-limit-up',
    enabled: 'speed-limit-up-enabled',
    title: '限制分组上传速度',
    label: '分组上传上限 (kB/s)',
  },
] as const
function toggleLimit(dir: (typeof directions)[number], event: Event) {
  const enabled = (event.target as HTMLInputElement).checked
  draft.value[dir.enabled] = enabled
  if (!enabled) draft.value[dir.rate] = (current.value || empty)[dir.rate]
}
const badRate = computed(() =>
  directions.some(({ rate, enabled }) => {
    const value = draft.value[rate]
    return !Number.isInteger(value) || value < (draft.value[enabled] ? 1 : 0) || value > 2147483
  }),
)
const duplicate = computed(() => !current.value && data.value?.has(draft.value.name.trim()))
function select(name: string) {
  selected.value = name
  draft.value = { ...(current.value || empty) }
  error.value = status.value = ''
}
watch(
  data,
  (map) => {
    if (map) select(map.has(selected.value) ? selected.value : map.keys().next().value || '')
  },
  { flush: 'sync' },
)
function change(name: string) {
  if (!dirty.value || window.confirm(t('有未保存的修改，确定放弃吗？'))) select(name)
}
async function save() {
  if (!data.value || blocked.value || badRate.value || duplicate.value || !dirty.value) return
  error.value = status.value = ''
  const next = { ...draft.value, name: current.value?.name ?? draft.value.name.trim() }
  try {
    const group = await write((c) => c.bandwidth.saveGroup(current.value, next))
    selected.value = group.name
    data.value = new Map(data.value).set(group.name, group)
    status.value = t('已保存并核对带宽分组')
  } catch (e) {
    error.value = describe(e)
  }
}
</script>
<template>
  <div class="group-editor detail-stack">
    <div class="line-controls">
      <h3>{{ t('带宽分组') }}</h3>
      <div class="spacer"></div>
      <button class="icon" :aria-label="t('刷新分组')" :disabled="busy || loading || dirty" @click="reload">
        <RefreshCw :size="15" />
      </button>
      <button class="edit-link" :disabled="busy || loading" @click="change('')">
        <Plus :size="15" />{{ t('新建分组') }}
      </button>
    </div>
    <p v-if="loading" class="muted">{{ t('正在读取…') }}</p>
    <p v-if="error" class="validation" role="alert">{{ error }}</p>
    <p v-if="status && !dirty" class="up" role="status">{{ status }}</p>
    <template v-if="data">
      <div class="group-list" v-if="data.size">
        <button
          v-for="name of data.keys()"
          :key="name"
          :aria-pressed="name === selected"
          :disabled="busy"
          @click="change(name)"
        >
          <span dir="auto">{{ name }}</span
          ><small>{{ counts.get(name) || 0 }}</small>
        </button>
      </div>
      <p class="notice">{{ t('同组任务共享限速。可在任务详情或右键菜单中分配分组。') }}</p>
      <label class="field"
        >{{ t('分组名称')
        }}<input v-model="draft.name" :disabled="!!current || busy" maxlength="128" autocomplete="off"
      /></label>
      <p v-if="duplicate" class="validation">{{ t('分组名称已存在') }}</p>
      <label class="choice"
        ><input type="checkbox" :disabled="busy" v-model="draft.honorsSessionLimits" />{{
          t('同时遵守全局限速')
        }}</label
      >
      <div class="setting-row" v-for="dir in directions" :key="dir.rate">
        <label class="choice"
          ><input
            type="checkbox"
            :checked="draft[dir.enabled]"
            @change="toggleLimit(dir, $event)"
            :disabled="busy"
          />{{ t(dir.title) }}</label
        >
        <label class="inline-number"
          ><input
            type="number"
            min="1"
            max="2147483"
            step="1"
            :aria-label="t(dir.label)"
            :disabled="busy || !draft[dir.enabled]"
            v-model.number="draft[dir.rate]"
          />
          kB/s</label
        >
      </div>
      <p v-if="badRate" class="validation">{{ t('启用限速时请填写正整数') }}</p>
      <div class="line-controls">
        <div class="spacer"></div>
        <button class="secondary" :disabled="busy || !dirty" @click="select(selected)">{{ t('撤销修改') }}</button>
        <button
          class="primary"
          :disabled="blocked || loading || !draft.name.trim() || duplicate || badRate || !dirty"
          @click="save"
        >
          {{ t('保存分组') }}
        </button>
      </div>
    </template>
  </div>
</template>
