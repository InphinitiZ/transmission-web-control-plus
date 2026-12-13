<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { Globe, Pencil, Trash2, Plus, RefreshCw, Undo2, ChevronUp, ChevronDown } from '@lucide/vue'
import { api, client, type TierPlan, type Tiers } from './client'
import { t, describe } from './i18n'
import { useConnection } from './remote'
import { useResource } from './resource'

const props = defineProps<{ hash: string }>()
const { write, busy, blocked, capabilities } = useConnection()
type Stat = {
  announce: string
  hasAnnounced: boolean
  lastAnnounceSucceeded: boolean
  lastAnnounceTimedOut: boolean
  announceState: number
  seederCount: number
  leecherCount: number
  nextAnnounceTime: number
  tier: number
}
const editor = client!.trackerTiers
const {
  data: stats,
  error,
  loading,
  reload,
} = useResource(async () => {
  const row = await api().inspector.read<{ trackerStats: Stat[] }>(props.hash, ['trackerStats'])
  if (!Array.isArray(row.trackerStats)) throw Error('invalid')
  return row.trackerStats.map((s, i) => ({
    site: editor.mask(s.announce),
    index: i,
    seeders: s.seederCount,
    peers: s.leecherCount,
    next: s.nextAnnounceTime,
    tier: s.tier,
    state:
      s.announceState === 3
        ? '汇报中'
        : !s.hasAnnounced
          ? '等待汇报'
          : s.lastAnnounceSucceeded
            ? '正常'
            : s.lastAnnounceTimedOut
              ? '超时'
              : '汇报失败',
  }))
}, 15000)
const initial = shallowRef<Tiers>()
const draft = shallowRef<string[][]>([])
const history = shallowRef<string[][][]>([])
const editing = ref(false)
const status = ref('')
const failure = ref('')
const address = ref('')
const target = ref<{ group: number; index?: number }>()
const preview = shallowRef<TierPlan>()
const consent = ref(false)
const dirty = computed(
  () => !!target.value || (!!initial.value && JSON.stringify(draft.value) !== JSON.stringify(initial.value.tiers)),
)
defineExpose({ dirty })
const lines = computed(() =>
  address.value
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean),
)
function paste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text/plain')
  if (text?.includes('\n')) {
    e.preventDefault()
    address.value = text
  }
}
function cancelInput() {
  address.value = ''
  target.value = undefined
  failure.value = ''
}
function cancel() {
  cancelInput()
  initial.value = undefined
  draft.value = []
  history.value = []
  preview.value = undefined
}
async function loadEditor() {
  editing.value = true
  failure.value = status.value = ''
  try {
    initial.value = await editor.read(props.hash)
    draft.value = initial.value.tiers
  } catch (e) {
    failure.value = describe(e)
  } finally {
    editing.value = false
  }
}
function change(fn: (copy: string[][]) => void) {
  const copy = draft.value.map((g) => g.slice())
  fn(copy)
  const groups = copy.filter((g) => g.length)
  try {
    editor.validate(groups)
  } catch (e) {
    failure.value = describe(e)
    return
  }
  history.value = [...history.value.slice(-19), draft.value]
  draft.value = groups
  cancelInput()
}
function setAddress() {
  if (!target.value || !lines.value.length) return
  const { group, index } = target.value
  if (index !== undefined && lines.value.length !== 1) {
    failure.value = t('替换时只能输入一个地址')
    return
  }
  change((copy) => {
    if (index !== undefined) copy[group][index] = lines.value[0]
    else copy[group] = [...(copy[group] || []), ...lines.value]
  })
}
function move(index: number, delta: number) {
  change((copy) => copy.splice(index + delta, 0, ...copy.splice(index, 1)))
}
function undo() {
  const last = history.value.at(-1)
  if (!last) return
  history.value = history.value.slice(0, -1)
  draft.value = last
  failure.value = ''
}
function plan() {
  failure.value = ''
  consent.value = false
  try {
    preview.value = editor.plan(initial.value!, draft.value)
  } catch (e) {
    failure.value = describe(e)
  }
}
async function save() {
  const proposal = preview.value
  if (!proposal || blocked.value) return
  try {
    const result = await write(() => proposal.apply(consent.value))
    cancel()
    status.value = result === 'reordered' ? t('已保存，服务端调整了同组内的顺序') : t('已保存并核对 Tracker')
    await reload()
  } catch (e) {
    preview.value = undefined
    failure.value = describe(e)
  }
}
function time(stamp: number) {
  return new Date(stamp * 1000).toLocaleTimeString(document.documentElement.lang, {
    hour: '2-digit',
    minute: '2-digit',
  })
}
watch(target, () => {
  failure.value = ''
})
</script>

<template>
  <div class="detail-stack tracker-panel">
    <div class="line-controls">
      <h3>{{ initial ? t('编辑分组') : t('Tracker 状态') }}</h3>
      <div class="spacer"></div>
      <template v-if="!initial">
        <button class="icon" :disabled="loading" :aria-label="t('刷新 Tracker')" @click="reload">
          <RefreshCw :size="16" />
        </button>
        <button
          v-if="capabilities.trackerTiers"
          class="edit-link"
          :disabled="blocked || editing"
          @click="loadEditor"
        >
          <Pencil :size="14" />{{ t('编辑分组') }}
        </button>
      </template>
      <button v-else :disabled="busy" class="edit-link" @click="cancel">{{ t('放弃编辑') }}</button>
    </div>
    <p v-if="failure" role="alert" class="validation">{{ failure }}</p>
    <p v-if="status" role="status" class="up">{{ status }}</p>
    <template v-if="!initial">
      <p v-if="error" role="alert" class="validation">{{ error }}</p>
      <p v-else-if="!stats" class="muted">{{ t('正在读取…') }}</p>
      <p v-else-if="!stats.length" class="muted">{{ t('没有 Tracker') }}</p>
      <article v-for="s in stats" :key="s.index" class="tracker-stat">
        <div class="line-controls">
          <Globe :size="16" /><strong class="path" dir="ltr">{{ s.site }}</strong>
          <div class="spacer"></div>
          <span
            :class="s.state === '正常' ? 'up' : s.state === '超时' || s.state === '汇报失败' ? 'danger' : 'muted'"
            >{{ t(s.state) }}</span
          >
        </div>
        <small
          >{{ t('组 {0}', s.tier + 1) }} · {{ t('做种 {0}', s.seeders >= 0 ? s.seeders : '—') }} ·
          {{ t('下载 {0}', s.peers >= 0 ? s.peers : '—') }}</small
        >
        <small v-if="s.next > 1">{{ t('下次汇报 {0}', time(s.next)) }}</small>
      </article>
    </template>
    <template v-else>
      <p class="notice">
        {{
          initial.private
            ? t('私有种子，请仅使用站点授权的地址。')
            : t('只编辑种子自身的地址，不包含服务端默认站点。')
        }}
        {{ t('为保护密钥，仅显示协议和站点。') }}
      </p>
      <template v-if="preview">
        <div class="tier-preview" v-for="key in ['before', 'after'] as const" :key="key">
          <strong>{{ key === 'before' ? t('修改前') : t('修改后') }}</strong>
          <p v-if="!preview[key].length">{{ t('没有 Tracker') }}</p>
          <div v-for="(group, i) of preview[key]" :key="i">
            <small>{{ t('组 {0}', i + 1) }}</small>
            <div class="path" v-for="label in group" :key="label" dir="ltr">{{ label }}</div>
          </div>
        </div>
        <label class="choice" v-if="preview.privateAdd || preview.clear"
          ><input type="checkbox" v-model="consent" :disabled="busy" />{{
            preview.clear ? t('确认清空此任务的全部 Tracker') : t('确认新地址可用于这个私有种子')
          }}</label
        >
        <div class="line-controls">
          <button class="secondary" :disabled="busy" @click="preview = undefined">{{ t('返回编辑') }}</button
          ><button
            class="primary"
            :disabled="blocked || ((preview.privateAdd || preview.clear) && !consent)"
            @click="save"
          >
            {{ t('确认应用') }}
          </button>
        </div>
      </template>
      <form v-else-if="target" class="detail-stack" @submit.prevent="setAddress">
        <label class="field"
          >{{ target.index === undefined ? t('添加地址') : t('替换地址') }} · {{ t('组 {0}', target.group + 1) }}
          <input
            type="password"
            @paste="paste"
            autocomplete="new-password"
            spellcheck="false"
            inputmode="url"
            v-model="address"
          />
        </label>
        <p class="muted" v-if="target.index === undefined">{{ t('可以一次粘贴多行地址，每行一个。') }}</p>
        <div v-for="(url, i) in lines" :key="i" class="path">{{ editor.mask(url) }}</div>
        <div class="line-controls">
          <button class="secondary" type="button" @click="cancelInput">{{ t('取消') }}</button>
          <button class="primary" type="submit" :disabled="!lines.length">{{ t('加入草稿') }}</button>
        </div>
      </form>
      <template v-else>
        <article class="tier-group" v-for="(group, i) of draft" :key="i">
          <div class="line-controls">
            <strong>{{ t('组 {0}', i + 1) }}</strong>
            <div class="spacer"></div>
            <button class="icon" :disabled="i === 0" :aria-label="t('上移分组')" @click="move(i, -1)">
              <ChevronUp />
            </button>
            <button
              class="icon"
              :disabled="i === draft.length - 1"
              :aria-label="t('下移分组')"
              @click="move(i, 1)"
            >
              <ChevronDown />
            </button>
            <button class="icon" :aria-label="t('添加地址')" @click="target = { group: i }"><Plus /></button>
          </div>
          <div class="line-controls" v-for="(url, j) of group" :key="j">
            <span dir="ltr" class="path">{{ editor.mask(url) }}</span>
            <div class="spacer"></div>
            <button class="icon" :aria-label="t('替换地址')" @click="target = { group: i, index: j }">
              <Pencil :size="15" />
            </button>
            <button class="icon" :aria-label="t('移除地址')" @click="change((copy) => copy[i].splice(j, 1))">
              <Trash2 :size="15" />
            </button>
          </div>
        </article>
        <div class="line-controls">
          <button class="edit-link" @click="target = { group: draft.length }">
            <Plus :size="15" />{{ t('新增分组') }}
          </button>
          <div class="spacer"></div>
          <button :disabled="!history.length" @click="undo"><Undo2 :size="14" />{{ t('撤销') }}</button>
        </div>
        <button class="primary" :disabled="blocked || !dirty" @click="plan">{{ t('预览修改') }}</button>
      </template>
    </template>
  </div>
</template>
