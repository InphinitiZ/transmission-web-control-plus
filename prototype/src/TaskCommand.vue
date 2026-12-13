<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import {
  api,
  client,
  identities,
  type Replacement,
  type BatchResult,
  type Group,
  type Member,
  type Sequence,
} from './client'
import type { Task, Management } from './tasks'
import { absolute, changeLocation } from './operations'
import { t, describe } from './i18n'
import { useConnection } from './remote'
import RenameDialog from './RenameDialog.vue'
import DialogShell from './DialogShell.vue'

const props = defineProps<{ command: Management; targets: Task[] }>()
const emit = defineEmits<{ close: []; success: [text: string]; groups: [] }>()
const { sessionInfo, blocked, busy, write } = useConnection()
const title = {
  rename: '重命名',
  location: '修改下载位置',
  sequential: '顺序下载',
  replace: '批量替换 Tracker',
  group: '分配带宽分组',
}
const mask = client!.trackerTiers.mask
const single = props.targets[0]
const path = ref(single.directory)
const move = ref(false)
const error = ref('')
const saving = ref(false)
const loading = ref(false)
const groups = shallowRef(new Map<string, Group>())
const members = shallowRef<Member[]>([])
const sequential = shallowRef<Sequence[]>([])
const value = ref<string | null>('')
const oldAddress = ref('')
const newAddress = ref('')
const preview = shallowRef<Replacement>()
const results = shallowRef<BatchResult[]>()
const accepted = ref(false)
const progress = ref(0)
const privateCount = computed(() => preview.value?.matches.filter((item) => item.isPrivate).length || 0)
const disabled = computed(() => {
  if (saving.value || loading.value || blocked.value) return true
  if (props.command === 'location') return !absolute(path.value.trim()) || path.value.trim() === single.directory
  if (props.command === 'group')
    return value.value === null || !members.value.length || members.value.every((row) => row.group === value.value)
  if (props.command === 'sequential')
    return (
      !sequential.value.length ||
      !value.value ||
      sequential.value.every((row) => row.sequential_download === (value.value === 'on'))
    )
  if (!preview.value)
    return (
      !oldAddress.value.trim() || !newAddress.value.trim() || oldAddress.value.trim() === newAddress.value.trim()
    )
  return !preview.value.matches.length || (!!privateCount.value && !accepted.value)
})
const reasons: Record<string, string> = {
  success: '替换成功',
  reordered: '已替换，组内顺序有变化',
  protected: '已保护私有种子',
  conflict: '分组冲突',
  duplicate: '已存在相同地址',
  changed: '数据已变更',
  unverified: '未能核对',
  read: '读取失败',
  write: '写入失败',
  mismatch: '结果不符',
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const ids = identities(props.targets)
    if (props.command === 'sequential') {
      sequential.value = await api().torrents.readSelection(ids, 'sequential_download')
    } else if (props.command === 'group') {
      groups.value = await api().bandwidth.readGroups()
      members.value = await api().bandwidth.readMembers(ids)
      const initial = members.value[0].group
      value.value =
        members.value.every((m) => m.group === initial) && (!initial || groups.value.has(initial)) ? initial : null
    }
  } catch (e) {
    error.value = describe(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)
function edit() {
  preview.value = undefined
  progress.value = 0
  accepted.value = false
  error.value = ''
}
function summary(values: string[]) {
  const ok = values.filter((v) => v === 'saved' || v === 'unchanged').length
  return (
    t('已核对 {0} / {1} 个任务', ok, values.length) + (ok < values.length ? t('，其余任务已变化或写入失败') : '')
  )
}
async function submit() {
  if (disabled.value) return
  error.value = ''
  saving.value = true
  try {
    switch (props.command) {
      case 'location':
        await write((c) => changeLocation(c, single, path.value.trim(), move.value))
        return emit('success', t('已核对新下载目录'))
      case 'sequential': {
        const report = await write((c) =>
          c.torrents.updateSelection(sequential.value, 'sequential_download', value.value === 'on'),
        )
        return emit('success', summary(report))
      }
      case 'group': {
        if (value.value === null) return
        const group = groups.value.get(value.value)
        if (value.value && !group) throw Error('changed')
        const report = await write((c) => c.bandwidth.moveMembers(members.value, group || null))
        return emit('success', summary(report))
      }
      case 'replace': {
        const plan = preview.value
        if (!plan) {
          preview.value = await api().torrents.previewTrackerReplacement(
            oldAddress.value.trim(),
            newAddress.value.trim(),
            Number(sessionInfo.value['rpc-version']),
            identities(props.targets),
          )
          return
        }
        results.value = await write(() => plan.apply((n) => (progress.value = n), accepted.value))
        oldAddress.value = newAddress.value = ''
      }
    }
  } catch (e) {
    if (props.command === 'replace') edit()
    error.value = describe(e)
  } finally {
    saving.value = false
  }
}
</script>
<template>
  <RenameDialog
    v-if="command === 'rename'"
    :task="single"
    :path="single.name"
    @close="emit('close')"
    @saved="emit('success', t('重命名成功'))"
  />
  <DialogShell v-else :title="t(title[command])" :locked="saving || busy" @close="emit('close')">
    <p v-if="error" class="validation" role="alert">{{ error }}</p>
    <p v-if="loading" class="muted">{{ t('正在读取…') }}</p>
    <template v-if="command === 'location'">
      <strong dir="auto" class="path">{{ single.name }}</strong>
      <label class="field"
        >{{ t('新下载目录') }}<input v-model="path" autocomplete="off" :disabled="busy"
      /></label>
      <label class="choice"
        ><input v-model="move" type="checkbox" :disabled="busy" />{{ t('移动现有文件') }}</label
      >
      <p class="notice">
        {{
          move
            ? t('服务端会把现有文件移动到新目录，大文件可能需要较长时间。')
            : t('只在新目录查找文件。原目录中的文件不会被移动。')
        }}
      </p>
      <p v-if="!absolute(path.trim())" class="validation">{{ describe(new Error('path')) }}</p>
    </template>
    <template v-else-if="command === 'replace'">
      <template v-if="results">
        <strong role="status">{{
          t('替换成功 {0} / {1}', results.filter((r) => r.status === 'success').length, results.length)
        }}</strong>
        <ul>
          <li v-for="row in results" :key="row.id" :class="row.status === 'failed' ? 'danger' : ''">
            {{ t(reasons[row.reason] || '未能核对') }} · {{ row.name }}
          </li>
        </ul>
      </template>
      <template v-else-if="preview">
        <p dir="ltr" class="path">{{ mask(oldAddress.trim()) }} → {{ mask(newAddress.trim()) }}</p>
        <strong role="status">{{ t('匹配 {0} / {1} 个任务', preview.matches.length, targets.length) }}</strong>
        <ul v-if="preview.matches.length">
          <li v-for="row in preview.matches" :key="row.id">
            {{ row.isPrivate ? t('私有') + ' · ' : '' }}{{ row.name }}
          </li>
        </ul>
        <label v-if="privateCount" class="choice"
          ><input v-model="accepted" type="checkbox" :disabled="busy" />{{
            t('确认新地址可用于这 {0} 个私有种子', privateCount)
          }}</label
        >
        <p v-if="saving">{{ t('已处理 {0} / {1}', progress, preview.matches.length) }}</p>
      </template>
      <template v-else>
        <p>{{ t('仅在选中的 {0} 个任务中精确匹配完整地址。', targets.length) }}</p>
        <label class="field"
          >{{ t('原 Tracker 地址')
          }}<input
            type="password"
            v-model="oldAddress"
            autocomplete="new-password"
            spellcheck="false"
            :disabled="saving"
        /></label>
        <label class="field"
          >{{ t('新 Tracker 地址')
          }}<input
            type="password"
            v-model="newAddress"
            autocomplete="new-password"
            spellcheck="false"
            :disabled="saving"
        /></label>
      </template>
    </template>
    <template v-else-if="!loading">
      <strong>{{ t('已选 {0} 个任务', targets.length) }}</strong>
      <template v-if="command === 'sequential'">
        <ul>
          <li v-for="row in sequential.slice(0, 100)" :key="row.hashString">
            {{ row.sequential_download ? t('开启') : t('关闭') }} · {{ row.name }}
          </li>
        </ul>
        <label class="field"
          >{{ t('顺序下载')
          }}<select v-model="value" :disabled="busy">
            <option value="">{{ t('保持不变') }}</option>
            <option value="on">{{ t('开启') }}</option>
            <option value="off">{{ t('关闭') }}</option>
          </select></label
        >
      </template>
      <template v-else>
        <ul>
          <li v-for="row in members.slice(0, 100)" :key="row.hashString">
            {{ row.group || t('未分组') }} · {{ row.name }}
          </li>
        </ul>
        <label class="field"
          >{{ t('带宽分组')
          }}<select v-model="value" :disabled="busy">
            <option :value="null">{{ t('保持不变') }}</option>
            <option value="">{{ t('未分组') }}</option>
            <option v-for="name in groups.keys()" :key="name" :value="name">{{ name }}</option>
          </select></label
        >
        <button class="edit-link" :disabled="busy" @click="emit('groups')">{{ t('管理带宽分组') }}</button>
      </template>
      <p class="muted" v-if="targets.length > 100">{{ t('另有 {0} 个任务', targets.length - 100) }}</p>
    </template>
    <template #footer>
      <button v-if="preview && !results" class="secondary" :disabled="saving" @click="edit">
        {{ t('返回编辑') }}
      </button>
      <button v-else class="secondary" :disabled="saving" @click="emit('close')">
        {{ results ? t('完成') : t('取消') }}
      </button>
      <button v-if="!results" class="primary" :disabled="disabled" @click="submit">
        {{ command === 'replace' && !preview ? t('预览替换') : t('确认应用') }}
      </button>
    </template>
  </DialogShell>
</template>
