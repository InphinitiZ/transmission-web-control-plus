<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Pause,
  Clock3,
  CircleAlert,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Ellipsis,
  Search,
  RotateCcw,
} from '@lucide/vue'
import { type Task, statuses, rateText, percent, duration, sizeText, ratio, remaining } from './tasks'
import FileIcon from './FileIcon.vue'

const props = defineProps<{ tasks: Task[]; hidden: string[]; dense: boolean; filtered: boolean }>()
const selected = defineModel<number[]>('selected', { required: true })
const emit = defineEmits<{ reset: []; info: [task: Task]; menu: [task: Task, event: MouseEvent] }>()
const icons = { downloading: ArrowDown, seeding: ArrowUp, paused: Pause, waiting: Clock3, error: CircleAlert }
const columns = [
  ['name', '任务名称'],
  ['size', '大小'],
  ['done', '进度'],
  ['status', '状态'],
  ['down', '下载速度'],
  ['up', '上传速度'],
  ['sent', '分享率'],
  ['eta', '剩余时间'],
] as const
type Key = (typeof columns)[number][0]
const pageSize = ref(20)
const page = ref(1)
const sort = ref<Key>()
const ascending = ref(true)
const pages = computed(() => Math.max(1, Math.ceil(props.tasks.length / pageSize.value)))
const visibleColumns = computed(() => columns.filter(([key]) => !props.hidden.includes(key)))
const collator = new Intl.Collator('zh-CN', { numeric: true })
function compare(a: Task, b: Task, key: Key) {
  if (key === 'name') return collator.compare(a.name, b.name)
  if (key === 'status') return Object.keys(statuses).indexOf(a.status) - Object.keys(statuses).indexOf(b.status)
  if (key === 'done') return percent(a) - percent(b)
  if (key === 'sent') return ratio(a) - ratio(b)
  if (key === 'eta') return remaining(a) - remaining(b)
  return a[key] - b[key]
}
const totalSize = computed(() => {
  const subset = new Set(selected.value)
  return props.tasks.reduce((sum, t) => sum + (!subset.size || subset.has(t.id) ? t.size : 0), 0)
})
const shown = computed(() => {
  const ordered = [...props.tasks],
    key = sort.value
  if (key) ordered.sort((a, b) => compare(a, b, key) * (ascending.value ? 1 : -1))
  return ordered.slice((page.value - 1) * pageSize.value, page.value * pageSize.value)
})
const onPage = computed(() => shown.value.filter((t) => selected.value.includes(t.id)).length)
const all = computed(() => !!shown.value.length && onPage.value === shown.value.length)
const list = ref<HTMLElement>()
function toggleAll() {
  const rest = selected.value.filter((id) => !shown.value.some((t) => t.id === id))
  selected.value = all.value ? rest : rest.concat(shown.value.map((t) => t.id))
}
function orderBy(key: Key) {
  if (key === sort.value && !ascending.value) sort.value = undefined
  else {
    ascending.value = key !== sort.value
    sort.value = key
  }
  firstPage()
}
function firstPage(clearSort = false) {
  if (clearSort) sort.value = undefined
  page.value = 1
  if (list.value) list.value.scrollTop = 0
}
watch(pages, (n) => (page.value = Math.min(page.value, n)))
watch(pageSize, () => firstPage())
watch(page, () => {
  if (list.value) list.value.scrollTop = 0
})
watch(
  () => props.hidden,
  (hidden) => {
    if (sort.value && hidden.includes(sort.value)) sort.value = undefined
  },
  { deep: true },
)
defineExpose({ firstPage })
</script>

<template>
  <div ref="list" class="list" :class="{ dense }" role="table" aria-label="任务列表">
    <div class="table-head grid-row" role="row">
      <div class="checkcell" role="columnheader">
        <input
          type="checkbox"
          aria-label="全选当前页"
          :checked="all"
          :indeterminate="!!onPage && !all"
          :disabled="!shown.length"
          @change="toggleAll"
        />
      </div>
      <div
        v-for="[key, name] in visibleColumns"
        :key="key"
        :class="key + '-cell'"
        role="columnheader"
        :aria-sort="key === sort ? (ascending ? 'ascending' : 'descending') : 'none'"
      >
        <button @click="orderBy(key)" :class="{ sorted: key === sort }" :title="'按' + name + '排序'">
          {{ name }}
          <component v-if="key === sort" :is="ascending ? ArrowUp : ArrowDown" :size="13" />
          <ArrowUpDown v-else-if="key === 'name'" :size="13" />
        </button>
      </div>
      <div class="last-cell" role="columnheader" aria-label="操作"></div>
    </div>
    <div
      v-for="t in shown"
      :key="t.id"
      :class="['grid-row', 'task', t.status, { checked: selected.includes(t.id) }]"
      role="row"
      :aria-selected="selected.includes(t.id)"
      @click="emit('info', t)"
    >
      <label class="checkcell" role="cell" @click.stop>
        <input v-model="selected" type="checkbox" :value="t.id" :aria-label="'选择 ' + t.name" />
      </label>
      <div class="name-cell" role="cell">
        <button :title="t.name">
          <FileIcon :kind="t.kind" /><span>{{ t.name }}</span>
        </button>
      </div>
      <div v-if="!hidden.includes('size')" class="size-cell" role="cell">{{ sizeText(t.size) }}</div>
      <div class="done-cell" role="cell">
        <div class="progress"><i :style="{ width: percent(t) + '%' }"></i></div>
        <span>{{ percent(t) }}%</span>
      </div>
      <div class="status-cell" role="cell">
        <span class="status-pill"
          ><component :is="icons[t.status]" :size="13" :stroke-width="2.45" />{{ statuses[t.status] }}</span
        >
      </div>
      <div v-if="!hidden.includes('down')" class="down-cell" :class="t.down ? 'down' : 'idle'" role="cell">
        <ArrowDown class="mobile-only" :size="13" />{{ rateText(t.down) }}
      </div>
      <div v-if="!hidden.includes('up')" class="up-cell" :class="t.up ? 'up' : 'idle'" role="cell">
        <ArrowUp class="mobile-only" :size="13" />{{ rateText(t.up) }}
      </div>
      <div v-if="!hidden.includes('sent')" class="sent-cell" role="cell">{{ ratio(t).toFixed(2) }}</div>
      <div v-if="!hidden.includes('eta')" class="eta-cell" role="cell">{{ duration(remaining(t)) }}</div>
      <div class="last-cell" role="cell">
        <button
          class="icon"
          :aria-label="'更多操作 ' + t.name"
          title="更多操作"
          @click.stop="emit('menu', t, $event)"
        >
          <Ellipsis :size="18" />
        </button>
      </div>
    </div>
    <div v-if="!tasks.length" class="empty">
      <Search :size="32" /><strong>{{ filtered ? '没有匹配的任务' : '暂时没有任务' }}</strong>
      <button v-if="filtered" @click="emit('reset')"><RotateCcw :size="15" />清除筛选</button>
    </div>
  </div>
  <footer class="list-footer">
    <span>共 {{ tasks.length }} 个任务</span>
    <span class="summary-size desktop-only"
      >{{ selected.length ? '已选大小' : '总大小' }} {{ sizeText(totalSize) }}</span
    >
    <label class="page-size"
      >每页 {{ pageSize }} 条 <ChevronDown :size="14" />
      <select v-model.number="pageSize" aria-label="每页任务数">
        <option v-for="n in [10, 20, 50, 100]" :key="n" :value="n">每页 {{ n }} 条</option>
      </select>
    </label>
    <button class="icon" aria-label="上一页" :disabled="page === 1" @click="page--">
      <ChevronLeft :size="16" />
    </button>
    <button
      v-for="n in pages"
      :key="n"
      :aria-current="page === n ? 'page' : undefined"
      class="page"
      @click="page = n"
    >
      {{ n }}
    </button>
    <button class="icon" aria-label="下一页" :disabled="page === pages" @click="page++">
      <ChevronRight :size="16" />
    </button>
  </footer>
</template>
