<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  PanelLeft,
  Menu,
  Search,
  Moon,
  Sun,
  Settings,
  Plus,
  X,
  Play,
  Pause,
  Trash2,
  Tag,
  ListFilter,
  Columns3,
  ChevronDown,
  Check,
  Info,
  CircleCheck,
  RotateCcw,
} from '@lucide/vue'
import Sidebar from './Sidebar.vue'
import SpeedChart from './SpeedChart.vue'
import TaskList from './TaskList.vue'
import TaskDialog from './TaskDialog.vue'
import {
  type Task,
  type Action,
  type Filter,
  active,
  makeTasks,
  labels as initialLabels,
  statuses,
  trackers,
  changeState,
  advance,
} from './tasks'

type DialogType = 'info' | 'settings' | 'add' | 'create' | 'label' | 'delete'
type Popup = 'columns' | 'filter' | 'row'
const tasks = ref(makeTasks())
const labels = ref([...initialLabels])
const tick = ref(0)
const live = ref(true)
const query = ref('')
const filter = ref<Filter>({ type: 'status', value: '' })
const selected = ref<number[]>([])
const selectedTasks = computed(() => tasks.value.filter((t) => selected.value.includes(t.id)))
const dialog = ref<{ type: DialogType; targets: Task[] }>()
const popup = ref<Popup>()
const row = ref<Task>()
const menuPosition = ref({ top: '0', left: '0' })
const search = ref<HTMLInputElement>()
const list = ref<InstanceType<typeof TaskList>>()
const hidden = ref<string[]>([])
const dense = ref(false)
const collapsed = ref(false)
const navOpen = ref(false)
const mobileSearch = ref(false)
const dark = ref(false)
const message = ref('')
const allStatus = { type: 'status', value: '' } as const
const extraFilters = ['全部进度', '未完成', '已完成', '正在传输'] as const
const extra = ref(0)
const optional = { size: '大小', down: '下载速度', up: '上传速度', sent: '分享率', eta: '剩余时间' }
const title = computed(() =>
  filter.value.type === 'status'
    ? statuses[filter.value.value as keyof typeof statuses] || '全部任务'
    : filter.value.value,
)
const filtered = computed(() =>
  tasks.value.filter((t) => {
    const { type, value } = filter.value
    if (value && t[type] !== value) return false
    if (
      (extra.value === 1 && t.done >= t.size) ||
      (extra.value === 2 && t.done < t.size) ||
      (extra.value === 3 && !active(t))
    )
      return false
    return [t.name, t.label, t.tracker].some((v) => v.toLowerCase().includes(query.value.trim().toLowerCase()))
  }),
)
const totalDown = computed(() => tasks.value.reduce((sum, t) => sum + t.down, 0))
const totalUp = computed(() => tasks.value.reduce((sum, t) => sum + t.up, 0))

// Keep changes scoped to the current filter, including multi-page selections.
watch([query, filter, extra], () => {
  selected.value = []
  list.value?.firstPage()
})
watch(filtered, (visible) => {
  const valid = new Set(visible.map((t) => t.id))
  if (selected.value.some((id) => !valid.has(id))) selected.value = selected.value.filter((id) => valid.has(id))
})
function choose(next: Filter) {
  navOpen.value = false
  filter.value = next
  query.value = ''
  extra.value = 0
  popup.value = undefined
}
const narrow = window.matchMedia('(max-width: 960px)')
function closeNav() {
  navOpen.value = false
}
function toggleNav() {
  if (narrow.matches) navOpen.value = !navOpen.value
  else collapsed.value = !collapsed.value
}
function togglePopup(value: Popup) {
  popup.value = popup.value === value ? undefined : value
}
function showMenu(task: Task, event: MouseEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  row.value = task
  menuPosition.value = {
    left: Math.max(8, box.right - 160) + 'px',
    top: (box.bottom + 188 < innerHeight ? box.bottom + 4 : box.top - 178) + 'px',
  }
  popup.value = 'row'
}
function open(type: DialogType, targets: Task[] = []) {
  popup.value = undefined
  navOpen.value = false
  dialog.value = { type, targets }
}
let toastTimer: number
function notify(text: string) {
  message.value = text
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (message.value = ''), 2400)
}
function act(action: Action, targets: Task[]) {
  if (action === 'delete' || action === 'label') return open(action, targets)
  const start = action === 'start'
  const changed = targets.filter((t) => active(t) !== start)
  changed.forEach((t) => changeState(t, start))
  dialog.value = undefined
  popup.value = undefined
  notify((start ? '已开始 ' : '已暂停 ') + changed.length + ' 个任务')
}
function remove() {
  const ids = new Set(dialog.value!.targets.map((t) => t.id))
  tasks.value = tasks.value.filter((t) => !ids.has(t.id))
  dialog.value = undefined
  notify('已移除 ' + ids.size + ' 个模拟任务')
}
function assign(label: string) {
  for (const t of dialog.value!.targets) t.label = label
  dialog.value = undefined
  notify('任务标签已更新')
}
function create(name: string, color: string) {
  labels.value.push({ name, color })
  dialog.value = undefined
  notify('已新建标签「' + name + '」')
}
let nextId = tasks.value.length
function add(name: string, label: string, start: boolean) {
  const t: Task = {
    id: ++nextId,
    name,
    label,
    status: 'paused',
    directory: '/downloads/' + label,
    tracker: trackers[0],
    size: 4096,
    done: 0,
    up: 0,
    down: 0,
    sent: 0,
    peers: 12,
    kind: /\.iso$/i.test(name) ? 'iso' : /\.(mp4|mkv)$/i.test(name) ? 'video' : 'folder',
  }
  if (start) changeState(t, true)
  tasks.value.unshift(t)
  choose(allStatus)
  selected.value = []
  list.value?.firstPage(true)
  dialog.value = undefined
  notify('已添加模拟任务')
}
function reset() {
  tasks.value = makeTasks()
  labels.value = [...initialLabels]
  selected.value = []
  choose(allStatus)
  list.value?.firstPage(true)
  tick.value = 0
  generation.value++
  dialog.value = undefined
  notify('已恢复示例数据')
}
const generation = ref(0)
function clearSearch() {
  query.value = ''
  mobileSearch.value = false
}
function setFilter(index: number) {
  extra.value = index
  popup.value = undefined
}
function restoreColumns() {
  hidden.value = []
  popup.value = undefined
}
function focusSearch() {
  mobileSearch.value = true
  requestAnimationFrame(() => search.value?.focus())
}
function shortcut(e: KeyboardEvent) {
  if (dialog.value) return
  if (e.key === 'Escape') {
    if (popup.value) popup.value = undefined
    else if (navOpen.value) navOpen.value = false
    else if (query.value || mobileSearch.value) {
      clearSearch()
      search.value?.blur()
    } else selected.value = []
  } else if (e.key === '/' && !e.metaKey && !e.ctrlKey && document.activeElement !== search.value) {
    e.preventDefault()
    focusSearch()
  }
}
try {
  dark.value = localStorage.getItem('twc-prototype.theme') === 'dark'
} catch {
  /* local file without storage */
}
watch(dark, () => {
  try {
    localStorage.setItem('twc-prototype.theme', dark.value ? 'dark' : 'light')
  } catch {
    /* optional */
  }
})
let timer: number
onMounted(() => {
  window.addEventListener('keydown', shortcut)
  narrow.addEventListener('change', closeNav)
  timer = window.setInterval(() => {
    if (!live.value || document.hidden) return
    advance(tasks.value, ++tick.value)
  }, 2000)
})
onUnmounted(() => {
  window.removeEventListener('keydown', shortcut)
  narrow.removeEventListener('change', closeNav)
  window.clearInterval(timer)
  window.clearTimeout(toastTimer)
})
</script>

<template>
  <div class="app" :class="{ dark, collapsed }">
    <div v-if="navOpen" class="shade" @click="navOpen = false"></div>
    <Sidebar
      :tasks="tasks"
      :labels="labels"
      :filter="filter"
      :open="navOpen"
      @close="navOpen = false"
      @select="choose"
      @create="open('create')"
    />
    <main :inert="navOpen">
      <header class="top">
        <button class="icon nav-toggle" aria-label="切换侧栏" aria-controls="nav" @click="toggleNav">
          <PanelLeft class="desktop-only" /><Menu class="mobile-only" />
        </button>
        <h1>{{ title }}</h1>
        <span class="count">{{ filtered.length }}</span>
        <div class="spacer"></div>
        <button class="icon mobile-only" aria-label="展开搜索" @click="focusSearch"><Search /></button>
        <label class="search" :class="{ expanded: mobileSearch }">
          <Search :size="17" />
          <input
            ref="search"
            v-model="query"
            type="text"
            autocomplete="off"
            aria-label="搜索任务"
            placeholder="搜索任务、标签或站点"
          />
          <button
            v-if="query || mobileSearch"
            class="icon"
            aria-label="清除搜索"
            @click.prevent="clearSearch"
          >
            <X :size="15" />
          </button>
          <kbd v-else>/</kbd>
        </label>
        <button
          class="icon"
          :aria-label="dark ? '切换浅色模式' : '切换深色模式'"
          :title="dark ? '切换浅色模式' : '切换深色模式'"
          @click="dark = !dark"
        >
          <Sun v-if="dark" /><Moon v-else />
        </button>
        <button class="icon" title="偏好设置" aria-label="偏好设置" @click="open('settings')"><Settings /></button>
        <i class="divider"></i>
        <button class="primary add-btn" @click="open('add')" aria-label="添加任务">
          <Plus :size="18" :stroke-width="2.4" /><span>添加任务</span>
        </button>
      </header>
      <SpeedChart :down="totalDown" :up="totalUp" :tick="tick" :key="generation" />
      <section class="toolbar" aria-label="任务操作">
        <button
          class="tool"
          :disabled="!selectedTasks.some((t) => !active(t))"
          @click="act('start', selectedTasks)"
          aria-label="开始"
          title="开始所选任务"
        >
          <Play />开始
        </button>
        <button
          class="tool"
          :disabled="!selectedTasks.some(active)"
          @click="act('pause', selectedTasks)"
          aria-label="暂停"
          title="暂停所选任务"
        >
          <Pause />暂停
        </button>
        <button
          class="tool remove"
          :disabled="!selected.length"
          @click="act('delete', selectedTasks)"
          aria-label="移除"
          title="移除所选任务"
        >
          <Trash2 />移除
        </button>
        <i class="divider"></i>
        <button
          class="tool"
          :disabled="!selected.length"
          @click="act('label', selectedTasks)"
          aria-label="设置标签"
          title="设置所选任务的标签"
        >
          <Tag />标签
        </button>
        <button class="selection" v-if="selected.length" aria-label="清空选择" @click="selected = []">
          已选 {{ selected.length }}<X :size="13" />
        </button>
        <div class="spacer"></div>
        <div class="anchor">
          <button
            class="tool filter"
            :class="{ highlight: extra }"
            @click="togglePopup('filter')"
            aria-label="筛选"
            :aria-expanded="popup === 'filter'"
          >
            <ListFilter /><span>{{ extra ? extraFilters[extra] : '筛选' }}</span
            ><ChevronDown :size="14" />
          </button>
          <div v-if="popup === 'filter'" class="popup">
            <button
              v-for="(name, i) of extraFilters"
              :key="i"
              @click="setFilter(i)"
              :class="{ current: extra === i }"
            >
              {{ name }} <Check v-if="extra === i" />
            </button>
          </div>
        </div>
        <div class="anchor desktop-only">
          <button
            class="tool"
            aria-label="列设置"
            :aria-expanded="popup === 'columns'"
            @click="togglePopup('columns')"
          >
            <Columns3 />列设置<ChevronDown :size="14" />
          </button>
          <div v-if="popup === 'columns'" class="popup">
            <label v-for="(name, key) in optional" :key="key" :class="key + '-toggle'">
              <input
                type="checkbox"
                :checked="!hidden.includes(key)"
                @change="hidden = hidden.includes(key) ? hidden.filter((v) => v !== key) : [...hidden, key]"
              />{{ name }}
            </label>
            <button
              class="line"
              @click="restoreColumns"
            >
              <RotateCcw />恢复默认列
            </button>
          </div>
        </div>
      </section>
      <TaskList
        ref="list"
        :tasks="filtered"
        :filtered="!!(filter.value || extra || query)"
        :hidden="hidden"
        :dense="dense"
        v-model:selected="selected"
        @reset="choose(allStatus)"
        @info="(t) => open('info', [t])"
        @menu="showMenu"
      />
    </main>
    <div v-if="popup" class="dismiss" @click="popup = undefined"></div>
    <div v-if="popup === 'row' && row" class="popup row-menu" :style="menuPosition">
      <button @click="open('info', [row])"><Info />任务详情</button>
      <button @click="act(active(row) ? 'pause' : 'start', [row])">
        <component :is="active(row) ? Pause : Play" />{{ active(row) ? '暂停' : '开始' }}
      </button>
      <button @click="act('label', [row])"><Tag />设置标签</button>
      <button class="line danger" @click="act('delete', [row])"><Trash2 />移除任务</button>
    </div>
    <TaskDialog
      v-if="dialog"
      :key="dialog.type"
      :type="dialog.type"
      :targets="dialog.targets"
      :labels="labels"
      v-model:live="live"
      v-model:dense="dense"
      @close="dialog = undefined"
      @action="(action) => act(action, dialog!.targets)"
      @create="create"
      @add="add"
      @remove="remove"
      @assign="assign"
      @reset="reset"
    />
    <Transition
      ><div class="toast" role="status" v-if="message"><CircleCheck :size="17" />{{ message }}</div></Transition
    >
  </div>
</template>
