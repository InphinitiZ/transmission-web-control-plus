<script setup lang="ts">
import { locale, t as tr } from './i18n'
import { preference } from './preferences'
import { online } from './remote'
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Pause,
  Clock3,
  CircleAlert,
  TriangleAlert,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Ellipsis,
  Search,
  RotateCcw,
} from '@lucide/vue'
import {
  type Task,
  hasWarning,
  statuses,
  rateText,
  percent,
  identity,
  ratioText,
  duration,
  sizeText,
  remaining,
} from './tasks'
import FileIcon from './FileIcon.vue'
import {
  columns,
  keys,
  isExtra,
  sortTasks,
  changeRule,
  columnText,
  type Key,
  type Sorting,
  type Extra,
} from './sorting'

const props = defineProps<{
  tasks: Task[]
  hidden: string[]
  extras: Extra[]
  dense: boolean
  filtered: boolean
  inspected?: string
}>()
const selected = defineModel<string[]>('selected', { required: true })
const sorting = defineModel<Sorting>('sorting', { required: true })
const emit = defineEmits<{ reset: []; info: [task: Task]; menu: [task: Task, event: MouseEvent] }>()
const icons = {
  downloading: ArrowDown,
  seeding: ArrowUp,
  paused: Pause,
  waiting: Clock3,
  checking: RotateCcw,
  error: CircleAlert,
}
function warningText(warning: NonNullable<Task['warning']>) {
  return tr(warning.label) + (warning.reason ? ' · ' + tr(warning.reason) : '')
}
const pageSize = preference<number>('pageSize', online ? 0 : 20, (n) => [0, 10, 20, 50, 100].includes(n))
const order = preference<Key[]>(
  'order',
  keys.slice(),
  (v) =>
    Array.isArray(v) &&
    new Set(v).size === v.length &&
    v.every((k) => keys.includes(k)) &&
    keys.every((k) => isExtra(k) || v.includes(k)),
)
// Append new columns to any valid, previously saved eight-column layout.
if (order.value.length !== keys.length)
  order.value = order.value.concat(keys.filter((k) => !order.value.includes(k)))
const widths = preference<Partial<Record<Key, number>>>(
  'widths',
  {},
  (v) => v && typeof v === 'object' && Object.values(v).every((n) => Number.isInteger(n) && n >= 65 && n <= 880),
)
const compact = matchMedia('(max-width:760px)')
const mobile = ref(compact.matches)
const drag = ref<Key>()
function beginDrag(key: Key, event: DragEvent) {
  drag.value = key
  event.dataTransfer?.setData('text/plain', key)
}
function move(key: Key) {
  const source = drag.value
  if (source && source !== key) {
    const keys = order.value.slice()
    keys.splice(keys.indexOf(source), 1)
    keys.splice(order.value.indexOf(key), 0, source)
    order.value = keys
  }
  drag.value = undefined
}
const minimum: Partial<Record<Key, number>> = {
  name: 145,
  size: 84,
  done: 128,
  status: 92,
  down: 100,
  up: 100,
  sent: 74,
  eta: 95,
}
function resize(key: Key, event: PointerEvent) {
  const grip = event.currentTarget as HTMLElement
  const cell = grip.parentElement!
  const start = cell.offsetWidth - event.clientX
  grip.setPointerCapture(event.pointerId)
  grip.onpointermove = (e) => {
    widths.value[key] = Math.min(880, Math.max(minimum[key] ?? 108, Math.round(start + e.clientX)))
  }
  grip.onlostpointercapture = () => {
    grip.onpointermove = null
  }
}
function restore() {
  order.value = keys.slice()
  widths.value = {}
  firstPage()
}
function colStyle(key: Key) {
  if (mobile.value) return
  const width = widths.value[key]
  return { order: order.value.indexOf(key), flex: width ? '0 0 ' + width + 'px' : undefined }
}
const page = ref(1)
const primary = computed(() => sorting.value.primary)
const pages = computed(() => (pageSize.value ? Math.max(1, Math.ceil(props.tasks.length / pageSize.value)) : 1))
const visibleExtras = computed(() => (mobile.value ? [] : props.extras))
const visibleColumns = computed(() =>
  keys.filter((key) => (isExtra(key) ? visibleExtras.value.includes(key) : !props.hidden.includes(key))),
)
const inlineKey = computed(() => {
  const key = primary.value?.key
  return key && isExtra(key) && !visibleExtras.value.includes(key) ? key : undefined
})
const totalSize = computed(() => {
  const subset = new Set(selected.value)
  return props.tasks.reduce((sum, t) => sum + (!subset.size || subset.has(identity(t)) ? t.size : 0), 0)
})
const pageNumbers = computed(() => {
  const first = Math.max(1, Math.min(page.value - 2, pages.value - 4))
  return Array.from({ length: Math.min(pages.value, 5) }, (_, i) => first + i)
})
const sorted = computed(() => sortTasks(props.tasks, sorting.value))
const rows = computed(() => {
  const ordered = sorted.value
  return pageSize.value ? ordered.slice((page.value - 1) * pageSize.value, page.value * pageSize.value) : ordered
})
const list = ref<HTMLElement>()
const top = ref(0)
const height = ref(540)
const rowHeight = computed(() => (mobile.value ? 106 : props.dense ? 39 : 50))
const start = computed(() => (pageSize.value ? 0 : Math.max(0, Math.floor(top.value / rowHeight.value) - 7)))
const end = computed(() =>
  pageSize.value
    ? rows.value.length
    : Math.min(rows.value.length, start.value + Math.ceil(height.value / rowHeight.value) + 14),
)
const shown = computed(() => (pageSize.value ? rows.value : rows.value.slice(start.value, end.value)))
const selectedSet = computed(() => new Set(selected.value))
const onPage = computed(() =>
  pageSize.value ? rows.value.filter((t) => selectedSet.value.has(identity(t))).length : selected.value.length,
)
const all = computed(() => !!rows.value.length && onPage.value === rows.value.length)
function toggleAll() {
  const keys = new Set(rows.value.map(identity))
  const rest = selected.value.filter((id) => !keys.has(id))
  selected.value = all.value ? rest : rest.concat([...keys])
}
function onScroll() {
  top.value = list.value?.scrollTop || 0
}
const observer = new ResizeObserver(() => {
  height.value = list.value?.clientHeight || 540
  mobile.value = compact.matches
})
onMounted(() => observer.observe(list.value!))
onUnmounted(() => observer.disconnect())
// Preserve the task at the top when a refresh inserts or removes earlier rows.
watch(
  rows,
  (next, old) => {
    if (!list.value || pageSize.value || !top.value) return
    const i = Math.floor(top.value / rowHeight.value)
    const anchor = old[i]
    if (!anchor || next[i] === anchor) return
    const index = next.findIndex((t) => identity(t) === identity(anchor))
    if (index !== i) {
      top.value =
        index === -1
          ? Math.min(top.value, Math.max(0, next.length * rowHeight.value - height.value))
          : top.value + (index - i) * rowHeight.value
      list.value.scrollTop = top.value
    }
  },
  { flush: 'post' },
)

function orderBy(key: Key) {
  const current = primary.value
  const next = current?.key === key && current.descending ? undefined : { key, descending: current?.key === key }
  sorting.value = changeRule(sorting.value, 'primary', next)
}
function firstPage(clearSort = false) {
  if (clearSort) sorting.value = { pinIssues: false }
  page.value = 1
  top.value = 0
  if (list.value) list.value.scrollTop = 0
}
watch(pages, (n) => (page.value = Math.min(page.value, n)))
watch(pageSize, () => firstPage())
watch(page, () => {
  if (list.value) list.value.scrollTop = 0
})
watch(sorting, () => firstPage())
const position = computed(() =>
  props.inspected ? sorted.value.findIndex((t) => identity(t) === props.inspected) : -1,
)
function neighbor(delta: number, reveal = false) {
  const index = position.value + delta
  const item = sorted.value[index]
  if (!item || position.value === -1) return
  if (reveal && list.value) {
    if (pageSize.value) {
      page.value = Math.floor(index / pageSize.value) + 1
      requestAnimationFrame(() => list.value?.querySelector('.inspected')?.scrollIntoView({ block: 'nearest' }))
    } else {
      const y = index * rowHeight.value
      if (y < top.value || y + rowHeight.value + 44 > top.value + height.value)
        list.value.scrollTop = Math.max(0, y - height.value / 2)
    }
  }
  return item
}
defineExpose({ firstPage, restore, neighbor })
</script>

<template>
  <div
    ref="list"
    class="list"
    :aria-rowcount="rows.length + 1"
    @scroll="onScroll"
    :class="{ dense, virtual: !pageSize, extended: visibleExtras.length }"
    :style="{ '--row-height': rowHeight + 'px' }"
    role="table"
    :aria-label="tr('任务列表')"
  >
    <div class="table-head grid-row" role="row">
      <div class="checkcell" role="columnheader">
        <input
          type="checkbox"
          :aria-label="pageSize ? tr('全选当前页') : tr('全选筛选结果')"
          :checked="all"
          :indeterminate="!!onPage && !all"
          :disabled="!shown.length"
          @change="toggleAll"
        />
      </div>
      <div
        v-for="key in visibleColumns"
        :key="key"
        :class="[key + '-cell', { dragging: drag === key, 'extra-cell': isExtra(key) }]"
        :style="colStyle(key)"
        @dragover.prevent
        @drop.prevent="move(key)"
        role="columnheader"
        :aria-sort="key === primary?.key ? (primary.descending ? 'descending' : 'ascending') : 'none'"
      >
        <button
          :draggable="!mobile"
          @dragstart="beginDrag(key, $event)"
          @dragend="drag = undefined"
          @click="orderBy(key)"
          :class="{ sorted: key === primary?.key }"
          :title="tr('按{0}排序', tr(columns[key]))"
          :aria-label="tr(columns[key])"
        >
          <span v-if="isExtra(key)">{{ tr(columns[key]) }}</span>
          <template v-else>{{
            locale === 'en' && key === 'down' ? 'Down' : locale === 'en' && key === 'up' ? 'Up' : tr(columns[key])
          }}</template>
          <component v-if="key === primary?.key" :is="primary.descending ? ArrowDown : ArrowUp" :size="13" />
          <ArrowUpDown v-else-if="key === 'name'" :size="13" />
        </button>
        <span
          class="grip"
          :title="tr('拖动调整{0}列宽，双击恢复', tr(columns[key]))"
          @pointerdown.prevent="resize(key, $event)"
          @dblclick="delete widths[key]"
        ></span>
      </div>
      <div class="last-cell" role="columnheader" :aria-label="tr('操作')"></div>
    </div>
    <!-- Keep a fixed virtual extent across DOM updates. Removing a focused
         checkbox can cause WebKit to lay out the list midway through a patch. -->
    <div
      role="rowgroup"
      :style="
        pageSize
          ? undefined
          : {
              height: rows.length * rowHeight + 'px',
              paddingTop: Math.min(start, rows.length) * rowHeight + 'px',
            }
      "
    >
      <div
        v-for="(t, i) in shown"
        :key="identity(t)"
        :aria-rowindex="start + i + 2"
        @contextmenu.prevent="emit('menu', t, $event)"
        :class="[
          'grid-row',
          'task',
          t.status,
          { checked: selectedSet.has(identity(t)), inspected: inspected === identity(t), warning: hasWarning(t) },
        ]"
        role="row"
        :aria-selected="selectedSet.has(identity(t))"
        @click="emit('info', t)"
      >
        <label class="checkcell" role="cell" @click.stop>
          <input v-model="selected" type="checkbox" :value="identity(t)" :aria-label="tr('选择 {0}', t.name)" />
        </label>
        <div class="name-cell" :style="colStyle('name')" role="cell">
          <button :title="t.warning ? t.name + '\n' + warningText(t.warning) : t.name">
            <TriangleAlert v-if="hasWarning(t)" class="warning-icon" :size="22" aria-hidden="true" />
            <CircleAlert v-else-if="t.status === 'error'" class="error-icon" :size="22" aria-hidden="true" />
            <FileIcon v-else :kind="t.kind" />
            <span class="task-name">
              {{ t.name }}
              <small v-if="t.warning" class="warning-reason">{{ tr(t.warning.reason || t.warning.label) }}</small>
              <small v-else-if="inlineKey" class="sort-value"
                >{{ tr(columns[inlineKey]) }} · {{ columnText(t, inlineKey) }}</small
              >
            </span>
          </button>
        </div>
        <div v-if="!hidden.includes('size')" class="size-cell" :style="colStyle('size')" role="cell">
          {{ sizeText(t.size) }}
        </div>
        <div class="done-cell" :style="colStyle('done')" role="cell">
          <div class="progress"><i :style="{ width: percent(t) + '%' }"></i></div>
          <span>{{ percent(t) }}%</span>
        </div>
        <div class="status-cell" :style="colStyle('status')" role="cell">
          <span class="status-pill" :title="t.warning && warningText(t.warning)"
            ><component :is="icons[t.status]" :size="13" :stroke-width="2.45" />{{ tr(statuses[t.status]) }}</span
          >
        </div>
        <div
          v-if="!hidden.includes('down')"
          class="down-cell"
          :style="colStyle('down')"
          :class="t.down ? 'down' : 'idle'"
          role="cell"
        >
          <ArrowDown class="mobile-only" :size="13" />{{ rateText(t.down) }}
        </div>
        <div
          v-if="!hidden.includes('up')"
          class="up-cell"
          :style="colStyle('up')"
          :class="t.up ? 'up' : 'idle'"
          role="cell"
        >
          <ArrowUp class="mobile-only" :size="13" />{{ rateText(t.up) }}
        </div>
        <div v-if="!hidden.includes('sent')" class="sent-cell" :style="colStyle('sent')" role="cell">
          {{ ratioText(t) }}
        </div>
        <div v-if="!hidden.includes('eta')" class="eta-cell" :style="colStyle('eta')" role="cell">
          {{ duration(remaining(t)) }}
        </div>
        <div
          v-for="key in visibleExtras"
          :key="key"
          class="extra-cell"
          :class="key + '-cell'"
          :style="colStyle(key)"
          role="cell"
        >
          <span :title="key === 'directory' ? t.directory : undefined">{{ columnText(t, key) }}</span>
        </div>
        <div class="last-cell" role="cell">
          <button
            class="icon"
            :aria-label="tr('更多操作 {0}', t.name)"
            :title="tr('更多操作')"
            @click.stop="emit('menu', t, $event)"
          >
            <Ellipsis :size="18" />
          </button>
        </div>
      </div>
    </div>
    <div v-if="!tasks.length" class="empty">
      <Search :size="32" /><strong>{{ filtered ? tr('没有匹配的任务') : tr('暂时没有任务') }}</strong>
      <button v-if="filtered" @click="emit('reset')"><RotateCcw :size="15" />{{ tr('清除筛选') }}</button>
    </div>
  </div>
  <footer class="list-footer">
    <span class="task-total">{{ tr('共 {0} 个任务', tasks.length) }}</span>
    <span class="summary-size desktop-only"
      >{{ selected.length ? tr('已选大小') : tr('总大小') }} {{ sizeText(totalSize) }}</span
    >
    <label class="page-size"
      >{{ pageSize ? tr('每页 {0} 条', pageSize) : tr('连续滚动') }} <ChevronDown :size="14" />
      <select v-model.number="pageSize" :aria-label="tr('每页任务数')">
        <option :value="0">{{ tr('连续滚动') }}</option>
        <option v-for="n in [10, 20, 50, 100]" :key="n" :value="n">{{ tr('每页 {0} 条', n) }}</option>
      </select>
    </label>
    <template v-if="pageSize">
      <button class="icon" :aria-label="tr('上一页')" :disabled="page === 1" @click="page--">
        <ChevronLeft :size="16" />
      </button>
      <button
        v-for="n in pageNumbers"
        :key="n"
        :aria-current="page === n ? 'page' : undefined"
        class="page"
        @click="page = n"
      >
        {{ n }}<span v-if="page === n" class="page-total">/ {{ pages }}</span>
      </button>
      <button class="icon" :aria-label="tr('下一页')" :disabled="page === pages" @click="page++">
        <ChevronRight :size="16" />
      </button>
    </template>
  </footer>
</template>
