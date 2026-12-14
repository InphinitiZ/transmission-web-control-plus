<script setup lang="ts">
import { computed, shallowRef, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  Pencil,
  ListOrdered,
  FolderInput,
  Network,
  Replace,
  RefreshCw,
  Gauge,
  ListChecks,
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
import SettingsDialog from './SettingsDialog.vue'
import AddDialog from './AddDialog.vue'
import TaskDetails from './TaskDetails.vue'
import TaskCommand from './TaskCommand.vue'
import { t as tr } from './i18n'
import Sidebar from './Sidebar.vue'
import SpeedChart from './SpeedChart.vue'
import TaskList from './TaskList.vue'
import SortMenu from './SortMenu.vue'
import { extraColumns, validSorting, type Sorting, type Extra } from './sorting'
import TaskDialog from './TaskDialog.vue'
import {
  type Task,
  type Action,
  type Management,
  type Filter,
  identity,
  labelsOf,
  hostsOf,
  colors,
  countFacets,
  active,
  makeTasks,
  labels as initialLabels,
  statusFilters,
  transferring,
  matchesStatus,
  trackers,
  changeState,
  advance,
} from './tasks'

import { useRemote, online, classic, type Addition, type LimitsChange } from './remote'
import { preference } from './preferences'
type DialogType = 'verify' | 'limits' | 'info' | 'settings' | 'add' | 'create' | 'label' | 'delete'
type Popup = 'columns' | 'filter' | 'sort' | 'row'
const remote = useRemote()
const {
  error,
  busy,
  reading,
  version,
  protocol,
  free,
  hasLabels,
  addLabels,
  blocked,
  capabilities,
  auto: live,
} = remote
const tasks = online ? remote.tasks : ref(makeTasks())
const facets = computed(() => countFacets(tasks.value))
const ownLabels = ref(online ? [] : [...initialLabels])
const labels = computed(() => {
  const all = new Map(ownLabels.value.map((l) => [l.name, l]))
  for (const name of facets.value.label.keys()) {
    if (!all.has(name)) all.set(name, { name, color: colors[all.size % colors.length] })
  }
  return Array.from(all.values())
})
const groupFilter = ref<string | null>(null)
const groupNames = computed(() => Array.from(new Set(tasks.value.flatMap((t) => (t.group ? [t.group] : [])))))
const groupManager = ref(false)
const graph = preference('graph', true, (v) => typeof v === 'boolean')
const conditions = ref({ status: '', label: '', tracker: '', directory: '' })
const dimensions = { status: '状态', label: '标签', tracker: 'Tracker', directory: '下载目录' }
const conditionCount = computed(
  () => Object.values(conditions.value).filter(Boolean).length + Number(groupFilter.value !== null),
)
const tick = ref(0)
const command = shallowRef<{ type: Management; targets: Task[] }>()
const details = ref<InstanceType<typeof TaskDetails>>()
const inspected = ref<string>()
const inspectedTask = computed(() =>
  inspected.value ? tasks.value.find((task) => task.hash === inspected.value) : undefined,
)
const overlay = matchMedia('(max-width:1100px)')
const cover = ref(overlay.matches)
function adjust() {
  cover.value = overlay.matches
}
watch(inspectedTask, (task) => {
  if (!task) inspected.value = undefined
})
function inspect(task: Task) {
  popup.value = undefined
  if (!online) return open('info', [task])
  if (inspected.value === task.hash) return
  if (details.value && !details.value.canLeave()) return
  inspected.value = task.hash
  if (cover.value) nextTick(() => document.querySelector<HTMLButtonElement>('.close-details')?.focus())
}
function closeDetails() {
  if (details.value && !details.value.canLeave()) return
  inspected.value = undefined
}
function step(delta: number) {
  if (!details.value?.canLeave()) return
  const task = list.value?.neighbor(delta, true)
  if (task) inspected.value = task.hash
}
function closeSettings() {
  groupManager.value = false
  dialog.value = undefined
}
function commandSuccess(text: string) {
  command.value = undefined
  notify(text)
}
const query = ref('')
// No category is selected until the user chooses one or the first list arrives.
const filter = ref<Filter>()
const selected = ref<string[]>([])
const selectedTasks = computed(() => {
  const set = new Set(selected.value)
  return set.size ? tasks.value.filter((t) => set.has(identity(t))) : []
})
const dialog = ref<{ type: DialogType; targets: Task[] }>()
const targets = computed(() => {
  const current = dialog.value
  if (!current) return []
  if (current.type !== 'info') return current.targets
  const task = tasks.value.find((t) => identity(t) === identity(current.targets[0]))
  return task ? [task] : []
})
watch(targets, (value) => {
  if (!value.length && dialog.value?.type === 'info') dialog.value = undefined
})
const popup = ref<Popup>()
const row = ref<Task>()
const menuTargets = computed(() =>
  row.value ? (selected.value.includes(identity(row.value)) ? selectedTasks.value : [row.value]) : [],
)
const menuPosition = ref({ top: '0', left: '0' })
const search = ref<HTMLInputElement>()
const list = ref<InstanceType<typeof TaskList>>()
const optional = { size: '大小', down: '下载速度', up: '上传速度', sent: '分享率', eta: '剩余时间' }
const sorting = preference<Sorting>('sort', { pinIssues: false }, validSorting)
const extras = preference<Extra[]>(
  'extraColumns',
  [],
  (v) =>
    Array.isArray(v) &&
    v.length === new Set(v).size &&
    v.every((k) => typeof k === 'string' && Object.hasOwn(extraColumns, k)),
)
const hidden = preference<string[]>(
  'hidden',
  [],
  (v) => Array.isArray(v) && v.every((k) => Object.hasOwn(optional, k)),
)
const dense = preference('compact', false, (v) => typeof v === 'boolean')
const collapsed = ref(false)
const navOpen = ref(false)
const mobileSearch = ref(false)
// Retain the theme from the local preview until this mount has a preference.
let previousDark = false
try {
  previousDark = localStorage.getItem('twc-prototype.theme') === 'dark'
} catch {
  /* Browser storage is optional */
}
const dark = preference('dark', previousDark, (v) => typeof v === 'boolean')
const message = ref('')
const allStatus = { type: 'status', value: '' } as const
const extraFilters = ['全部进度', '未完成', '已完成', '正在传输'] as const
const extra = ref(0)
const title = computed(() => {
  if (!filter.value) return tr('任务列表')
  return filter.value.type === 'status'
    ? tr(statusFilters[filter.value.value as keyof typeof statusFilters] || '全部任务')
    : filter.value.value
})
const filtered = computed(() => {
  const { status, label, tracker, directory } = conditions.value
  const text = query.value.trim().toLowerCase()
  if (!text && !conditionCount.value && !extra.value) return tasks.value
  return tasks.value.filter((t) => {
    if (
      (status && !matchesStatus(t, status)) ||
      (directory && t.directory !== directory) ||
      (groupFilter.value !== null && t.group !== groupFilter.value) ||
      (label && !labelsOf(t).includes(label)) ||
      (tracker && !hostsOf(t).includes(tracker))
    )
      return false
    if (
      (extra.value === 1 && t.done >= t.size) ||
      (extra.value === 2 && t.done < t.size) ||
      (extra.value === 3 && !transferring(t))
    )
      return false
    return !text || [t.name, ...labelsOf(t), ...hostsOf(t)].some((v) => v.toLowerCase().includes(text))
  })
})
const totalDown = computed(() => tasks.value.reduce((sum, t) => sum + t.down, 0))
const totalUp = computed(() => tasks.value.reduce((sum, t) => sum + t.up, 0))

// The live list is replaced on the first successful read, even for an empty
// library. The offline demo already has its tasks when the component starts.
watch(
  tasks,
  () => {
    if (filter.value) return
    if (facets.value.status.has('downloading')) conditions.value.status = 'downloading'
    updateTitle()
  },
  { once: true, immediate: !online },
)

// Keep changes scoped to the current filter, including multi-page selections.
watch(
  [query, conditions, extra, groupFilter],
  () => {
    // Searches and advanced filters during connection also count as a choice.
    if (!filter.value) updateTitle()
    selected.value = []
    list.value?.firstPage()
  },
  { deep: true },
)
watch(filtered, (visible) => {
  if (!selected.value.length) return
  const valid = new Set(visible.map(identity))
  if (selected.value.some((id) => !valid.has(id))) selected.value = selected.value.filter((id) => valid.has(id))
})
function choose(next: Filter) {
  navOpen.value = false
  filter.value = next
  groupFilter.value = null
  conditions.value = { status: '', label: '', tracker: '', directory: '', [next.type]: next.value }
  query.value = ''
  extra.value = 0
  popup.value = undefined
}
function updateTitle() {
  const keys = ['status', 'label', 'tracker'] as const
  const type = keys.find((key) => conditions.value[key]) || 'status'
  filter.value = { type, value: conditions.value[type] }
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
    left:
      Math.max(8, Math.min(event.type === 'contextmenu' ? event.clientX : box.right - 202, innerWidth - 210)) +
      'px',
    top:
      Math.max(8, Math.min(event.type === 'contextmenu' ? event.clientY : box.bottom + 4, innerHeight - 485)) +
      'px',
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
async function perform(operation: () => Promise<string>) {
  if (blocked.value) return
  popup.value = undefined
  const pending = dialog.value
  try {
    const result = await operation()
    if (pending === dialog.value) dialog.value = undefined
    notify(result)
  } catch (e) {
    if (pending === dialog.value) dialog.value = undefined
    const code = e instanceof Error ? e.message : ''
    notify(
      code === 'changed'
        ? tr('任务或连接已变更，请重新选择')
        : code === 'file'
          ? tr('请检查链接或种子文件')
          : tr('操作未确认，请刷新并核对任务'),
    )
  }
}
function confirmAction(args: LimitsChange) {
  const current = dialog.value!
  if (current.type === 'limits' || current.type === 'verify') {
    const action = current.type
    return perform(() => remote.apply(action, current.targets, args))
  }
}
function act(action: Action, targets: Task[]) {
  if (!targets.length || blocked.value) return
  if (
    action === 'rename' ||
    action === 'location' ||
    action === 'sequential' ||
    action === 'replace' ||
    action === 'group'
  ) {
    popup.value = undefined
    command.value = { type: action, targets }
    return
  }
  if (action !== 'start' && action !== 'pause') return open(action, targets)
  if (online) return perform(() => remote.apply(action, targets))
  const start = action === 'start'
  const changed = targets.filter((t) => active(t) !== start)
  changed.forEach((t) => changeState(t, start))
  dialog.value = undefined
  popup.value = undefined
  notify(tr(start ? '已开始 {0} 个任务' : '已暂停 {0} 个任务', changed.length))
}
function remove() {
  if (online) return perform(() => remote.apply('delete', targets.value))
  const ids = new Set(dialog.value!.targets.map((t) => t.id))
  tasks.value = tasks.value.filter((t) => !ids.has(t.id))
  dialog.value = undefined
  notify(tr('已移除 {0} 个模拟任务', ids.size))
}
function assign(label: string, remove: boolean) {
  if (online) return perform(() => remote.apply('label', targets.value, {}, label, remove))
  for (const t of dialog.value!.targets) t.label = label
  dialog.value = undefined
  notify(tr('任务标签已更新'))
}
function create(name: string, color: string) {
  ownLabels.value.push({ name, color })
  dialog.value = undefined
  notify(tr('已新建标签「{0}」', name))
}
let nextId = tasks.value.length
function added(text: string) {
  dialog.value = undefined
  notify(text)
}
function add(data: Addition) {
  const { source: name, label, start } = data
  const t: Task = {
    id: ++nextId,
    added: Math.floor(Date.now() / 1000),
    downloaded: 0,
    queue: tasks.value.length,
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
  list.value?.firstPage()
  dialog.value = undefined
  notify(tr('已添加模拟任务'))
}
function reset() {
  tasks.value = makeTasks()
  ownLabels.value = [...initialLabels]
  selected.value = []
  choose(allStatus)
  list.value?.firstPage(true)
  tick.value = 0
  generation.value++
  dialog.value = undefined
  notify(tr('已恢复示例数据'))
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
  list.value?.restore()
  hidden.value = []
  extras.value = []
  popup.value = undefined
}
function focusSearch() {
  mobileSearch.value = true
  requestAnimationFrame(() => search.value?.focus())
}
function shortcut(e: KeyboardEvent) {
  if (dialog.value || command.value || document.querySelector('dialog[open]')) return
  if (e.key === 'Escape') {
    if (popup.value) popup.value = undefined
    else if (navOpen.value) navOpen.value = false
    else if (inspected.value) closeDetails()
    else if (query.value || mobileSearch.value) {
      clearSearch()
      search.value?.blur()
    } else selected.value = []
  } else if (
    e.key === '/' &&
    !e.metaKey &&
    !e.ctrlKey &&
    !document.activeElement?.matches('input,textarea,select,[contenteditable]')
  ) {
    e.preventDefault()
    focusSearch()
  }
}
async function refresh(force = false) {
  if (reading.value || busy.value) return
  await remote.refresh(force)
  if (!error.value) tick.value++
}
let timer: number
onMounted(() => {
  window.addEventListener('keydown', shortcut)
  overlay.addEventListener('change', adjust)
  narrow.addEventListener('change', closeNav)
  if (online) void refresh(true)
  timer = window.setInterval(() => {
    if (!live.value || document.hidden) return
    if (online) return void refresh()
    advance(tasks.value, ++tick.value)
  }, 2000)
})
onUnmounted(() => {
  window.removeEventListener('keydown', shortcut)
  overlay.removeEventListener('change', adjust)
  narrow.removeEventListener('change', closeNav)
  window.clearInterval(timer)
  window.clearTimeout(toastTimer)
})
</script>

<template>
  <div class="app" :class="{ dark, collapsed, inspecting: !!inspectedTask }">
    <div v-if="navOpen" class="shade" @click="navOpen = false"></div>
    <Sidebar
      :inert="!!inspectedTask && cover"
      :tasks="tasks"
      :labels="labels.slice(0, 100)"
      :facets="facets"
      :version="version"
      :protocol="protocol"
      :free="free"
      :connected="!!version && !error"
      :can-label="!online || hasLabels"
      :filter="filter"
      :open="navOpen"
      @close="navOpen = false"
      @select="choose"
      @create="open('create')"
    />
    <main :inert="navOpen || (!!inspectedTask && cover)">
      <header class="top">
        <button class="icon nav-toggle" :aria-label="tr('切换侧栏')" aria-controls="nav" @click="toggleNav">
          <PanelLeft class="desktop-only" /><Menu class="mobile-only" />
        </button>
        <h1>{{ title }}</h1>
        <span v-if="!online || version" class="count">{{ filtered.length }}</span>
        <div class="spacer"></div>
        <a v-if="online" class="classic" :href="classic">{{ tr('经典界面') }}</a>
        <button class="icon mobile-only" :aria-label="tr('展开搜索')" @click="focusSearch"><Search /></button>
        <label class="search" :class="{ expanded: mobileSearch }">
          <Search :size="17" />
          <input
            ref="search"
            v-model="query"
            type="text"
            autocomplete="off"
            :aria-label="tr('搜索任务')"
            :placeholder="tr('搜索任务、标签或站点')"
          />
          <button
            v-if="query || mobileSearch"
            class="icon"
            :aria-label="tr('清除搜索')"
            @click.prevent="clearSearch"
          >
            <X :size="15" />
          </button>
          <kbd v-else>/</kbd>
        </label>
        <button
          class="icon"
          :aria-label="dark ? tr('切换浅色模式') : tr('切换深色模式')"
          :title="dark ? tr('切换浅色模式') : tr('切换深色模式')"
          @click="dark = !dark"
        >
          <Sun v-if="dark" /><Moon v-else />
        </button>
        <button class="icon" :title="tr('偏好设置')" :aria-label="tr('偏好设置')" @click="open('settings')">
          <Settings />
        </button>
        <i class="divider"></i>
        <button class="primary add-btn" :disabled="blocked" @click="open('add')" :aria-label="tr('添加任务')">
          <Plus :size="18" :stroke-width="2.4" /><span>{{ tr('添加任务') }}</span>
        </button>
      </header>
      <SpeedChart v-if="graph" :down="totalDown" :up="totalUp" :tick="tick" :key="generation" />
      <div v-if="online && (error || !version)" class="connection" role="status">
        {{ tr(error || '正在连接 Transmission…') }}
        <button v-if="error" :disabled="reading" @click="refresh(true)">{{ tr('重试') }}</button>
      </div>
      <section class="toolbar" :aria-label="tr('任务操作')">
        <button
          class="tool"
          :disabled="blocked || !selectedTasks.some((t) => !active(t))"
          @click="act('start', selectedTasks)"
          :aria-label="tr('开始')"
          :title="tr('开始所选任务')"
        >
          <Play /><span>{{ tr('开始') }}</span>
        </button>
        <button
          class="tool"
          :disabled="blocked || !selectedTasks.some(active)"
          @click="act('pause', selectedTasks)"
          :aria-label="tr('暂停')"
          :title="tr('暂停所选任务')"
        >
          <Pause /><span>{{ tr('暂停') }}</span>
        </button>
        <button
          class="tool remove"
          :disabled="blocked || !selected.length"
          @click="act('delete', selectedTasks)"
          :aria-label="tr('移除')"
          :title="tr('移除所选任务')"
        >
          <Trash2 /><span>{{ tr('移除') }}</span>
        </button>
        <i class="divider"></i>
        <button
          class="tool"
          :disabled="blocked || !selected.length"
          @click="act('label', selectedTasks)"
          v-if="!online || hasLabels"
          :aria-label="tr('设置标签')"
          :title="tr('设置所选任务的标签')"
        >
          <Tag /><span>{{ tr('标签') }}</span>
        </button>
        <button
          v-if="online"
          class="tool desktop-only"
          :disabled="blocked || !selected.length"
          :aria-label="tr('校验')"
          :title="tr('校验')"
          @click="act('verify', selectedTasks)"
        >
          <ListChecks /><span>{{ tr('校验') }}</span>
        </button>
        <button
          v-if="online"
          class="tool desktop-only"
          :disabled="blocked || !selected.length"
          :aria-label="tr('限速')"
          :title="tr('限速')"
          @click="act('limits', selectedTasks)"
        >
          <Gauge /><span>{{ tr('限速') }}</span>
        </button>
        <button class="selection" v-if="selected.length" :aria-label="tr('清空选择')" @click="selected = []">
          {{ tr('已选 {0}', selected.length) }}<X :size="13" />
        </button>
        <div class="spacer"></div>
        <button
          v-if="online"
          class="icon"
          :title="live ? tr('立即刷新') : tr('自动刷新已暂停，点击手动刷新')"
          :aria-label="tr('刷新任务')"
          :disabled="busy || reading"
          @click="refresh(true)"
        >
          <RefreshCw :size="16" :class="{ spinning: reading }" />
        </button>
        <div class="anchor">
          <button
            class="tool filter"
            :class="{ highlight: extra || conditionCount }"
            @click="togglePopup('filter')"
            :aria-label="tr('筛选')"
            :aria-expanded="popup === 'filter'"
          >
            <ListFilter /><span>{{
              extra ? tr(extraFilters[extra]) : conditionCount ? tr('筛选 {0}', conditionCount) : tr('筛选')
            }}</span
            ><ChevronDown :size="14" />
          </button>
          <div v-if="popup === 'filter'" class="popup combos">
            <label v-for="(text, key) of dimensions" :key="key">
              {{ tr(text) }}
              <select v-model="conditions[key]" :aria-label="tr('筛选{0}', tr(text))" @change="updateTitle">
                <option value="">{{ tr('全部') }}</option>
                <option
                  v-for="value in key === 'status' ? Object.keys(statusFilters) : facets[key].keys()"
                  :key="value"
                  :value="value"
                >
                  {{ key === 'status' ? tr(statusFilters[value as keyof typeof statusFilters]) : value }}
                </option>
              </select>
            </label>
            <label v-if="capabilities.bandwidthGroups"
              >{{ tr('带宽分组') }}
              <select :aria-label="tr('筛选带宽分组')" v-model="groupFilter">
                <option :value="null">{{ tr('全部') }}</option>
                <option value="">{{ tr('未分组') }}</option>
                <option v-for="name in groupNames" :key="name" :value="name">{{ name }}</option>
              </select>
            </label>
            <button
              v-for="(name, i) of extraFilters"
              :key="i"
              @click="setFilter(i)"
              :class="{ current: extra === i }"
            >
              {{ tr(name) }} <Check v-if="extra === i" />
            </button>
            <button class="line" @click="choose(allStatus)"><RotateCcw />{{ tr('重置全部条件') }}</button>
          </div>
        </div>
        <SortMenu v-model="sorting" :open="popup === 'sort'" @toggle="togglePopup('sort')" />
        <div class="anchor desktop-only">
          <button
            class="tool"
            :aria-label="tr('列设置')"
            :aria-expanded="popup === 'columns'"
            @click="togglePopup('columns')"
          >
            <Columns3 /><span>{{ tr('列设置') }}</span
            ><ChevronDown :size="14" />
          </button>
          <div v-if="popup === 'columns'" class="popup column-menu">
            <label v-for="(name, key) in optional" :key="key" :class="key + '-toggle'">
              <input
                type="checkbox"
                :checked="!hidden.includes(key)"
                @change="hidden = hidden.includes(key) ? hidden.filter((v) => v !== key) : [...hidden, key]"
              />{{ tr(name) }}
            </label>
            <label v-for="(name, key) in extraColumns" :key="key" :class="key + '-toggle'">
              <input type="checkbox" v-model="extras" :value="key" />{{ tr(name) }}
            </label>
            <button class="line" @click="restoreColumns"><RotateCcw />{{ tr('恢复默认列') }}</button>
          </div>
        </div>
      </section>
      <TaskList
        v-if="!online || version"
        ref="list"
        :tasks="filtered"
        :filtered="!!(conditionCount || extra || query)"
        :hidden="hidden"
        :extras="extras"
        :dense="dense"
        v-model:sorting="sorting"
        v-model:selected="selected"
        @reset="choose(allStatus)"
        :inspected="inspected"
        @info="inspect"
        @menu="showMenu"
      />
    </main>
    <TaskDetails
      v-if="inspectedTask"
      ref="details"
      :task="inspectedTask"
      :previous="!!list?.neighbor(-1)"
      :next="!!list?.neighbor(1)"
      @step="step"
      @close="closeDetails"
      @action="act($event, [inspectedTask])"
    />
    <TaskCommand
      v-if="command && !groupManager"
      @groups="groupManager = true"
      :command="command.type"
      :targets="command.targets"
      @close="command = undefined"
      @success="commandSuccess"
    />
    <div v-if="popup" class="dismiss" @click="popup = undefined"></div>
    <div v-if="popup === 'row' && row" class="popup row-menu" :style="menuPosition">
      <button @click="inspect(row)"><Info />{{ tr('任务详情') }}</button>
      <small v-if="menuTargets.length > 1">{{ tr('已选 {0} 个任务', menuTargets.length) }}</small>
      <button v-if="menuTargets.some((t) => !active(t))" :disabled="blocked" @click="act('start', menuTargets)">
        <Play />{{ tr('开始') }}
      </button>
      <button v-if="menuTargets.some(active)" :disabled="blocked" @click="act('pause', menuTargets)">
        <Pause />{{ tr('暂停') }}
      </button>
      <button v-if="!online || hasLabels" :disabled="blocked" @click="act('label', menuTargets)">
        <Tag />{{ tr('设置标签') }}
      </button>
      <button v-if="online" :disabled="blocked" @click="act('verify', menuTargets)">
        <ListChecks />{{ tr('校验') }}
      </button>
      <button v-if="online" :disabled="blocked" @click="act('limits', menuTargets)">
        <Gauge />{{ tr('限速') }}
      </button>
      <template v-if="online">
        <button v-if="menuTargets.length === 1" :disabled="blocked" @click="act('rename', menuTargets)">
          <Pencil />{{ tr('重命名') }}
        </button>
        <button v-if="menuTargets.length === 1" :disabled="blocked" @click="act('location', menuTargets)">
          <FolderInput />{{ tr('修改位置') }}
        </button>
        <button v-if="capabilities.sequentialDownload" :disabled="blocked" @click="act('sequential', menuTargets)">
          <ListOrdered />{{ tr('顺序下载') }}
        </button>
        <button v-if="capabilities.bandwidthGroups" :disabled="blocked" @click="act('group', menuTargets)">
          <Network />{{ tr('带宽分组') }}
        </button>
        <button v-if="capabilities.trackerTiers" :disabled="blocked" @click="act('replace', menuTargets)">
          <Replace />{{ tr('批量替换 Tracker') }}
        </button>
      </template>
      <button class="line danger" :disabled="blocked" @click="act('delete', menuTargets)">
        <Trash2 />{{ tr('移除任务') }}
      </button>
    </div>
    <SettingsDialog
      v-if="online && (groupManager || dialog?.type === 'settings')"
      :initial-groups="groupManager"
      v-model:dense="dense"
      v-model:dark="dark"
      v-model:graph="graph"
      @close="closeSettings"
    />
    <AddDialog
      v-else-if="online && dialog?.type === 'add'"
      :labels="labels"
      :directories="facets.directory"
      @close="dialog = undefined"
      @success="added"
    />
    <TaskDialog
      v-else-if="dialog"
      :key="dialog.type"
      :type="dialog.type"
      :targets="targets"
      :blocked="blocked"
      :can-label="!online || hasLabels"
      :can-add-label="!online || addLabels"
      @confirm="confirmAction"
      :labels="labels"
      v-model:live="live"
      v-model:dense="dense"
      @close="dialog = undefined"
      @action="(action) => act(action, targets)"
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
