<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  X,
  ChevronUp,
  ChevronDown,
  Pause,
  Play,
  Gauge,
  Tag,
  FolderInput,
  Pencil,
  ListOrdered,
  Trash2,
  ListChecks,
  ArrowDown,
  ArrowUp,
  Network,
} from '@lucide/vue'
import { useConnection } from './remote'
import { t } from './i18n'
import {
  labelsOf,
  percent,
  ratioText,
  duration,
  remaining,
  statuses,
  sizeText,
  active,
  rateText,
  type Task,
  type Action,
  hasWarning,
} from './tasks'
import FileIcon from './FileIcon.vue'
import TaskNotice from './TaskNotice.vue'
import FilePanel from './FilePanel.vue'
import TrackerPanel from './TrackerPanel.vue'
import PiecePanel from './PiecePanel.vue'
import PeerPanel from './PeerPanel.vue'

const props = defineProps<{ task: Task; previous: boolean; next: boolean }>()
const emit = defineEmits<{ close: []; step: [delta: number]; action: [action: Action] }>()
const { capabilities, blocked, busy } = useConnection()
const tabs = { info: '概览', files: '文件', trackers: 'Tracker', peers: '节点', pieces: '分片' }
type Tab = keyof typeof tabs
const tab = ref<Tab>('info')
const options = computed(() =>
  (Object.keys(tabs) as Tab[]).filter((key) => key !== 'pieces' || capabilities.value.pieceAvailability),
)
const panel = ref<{ dirty?: boolean }>()
const bar = ref<HTMLElement>()
const body = ref<HTMLElement>()
function canLeave() {
  return !busy.value && (!panel.value?.dirty || window.confirm(t('有未保存的修改，确定放弃吗？')))
}
defineExpose({ canLeave })
function choose(key: Tab) {
  if (tab.value !== key && canLeave()) tab.value = key
}
function cycle(step: number) {
  const keys = options.value
  const next = (keys.indexOf(tab.value) + step + keys.length) % keys.length
  choose(keys[next])
  bar.value?.querySelectorAll('button')[keys.indexOf(tab.value)]?.focus()
}
watch(options, (keys) => {
  if (!keys.includes(tab.value)) tab.value = 'info'
})
watch([tab, () => props.task.hash], async () => {
  await nextTick()
  body.value?.scrollTo(0, 0)
})
const speeds = computed(() => [
  {
    label: '下载限速',
    value: props.task.speed?.downloadLimited ? props.task.speed.downloadLimit + ' kB/s' : t('不限速'),
  },
  {
    label: '上传限速',
    value: props.task.speed?.uploadLimited ? props.task.speed.uploadLimit + ' kB/s' : t('不限速'),
  },
])
</script>
<template>
  <section class="inspector" role="region" :aria-label="t('任务详情')">
    <header>
      <div class="line-controls">
        <h2>{{ t('任务详情') }}</h2>
        <div class="spacer"></div>
        <button class="icon" :aria-label="t('上一个任务')" :disabled="!previous || busy" @click="emit('step', -1)">
          <ChevronUp />
        </button>
        <button class="icon" :aria-label="t('下一个任务')" :disabled="!next || busy" @click="emit('step', 1)">
          <ChevronDown />
        </button>
        <button class="icon close-details" :aria-label="t('关闭详情')" :disabled="busy" @click="emit('close')">
          <X />
        </button>
      </div>
      <div class="task-title">
        <FileIcon :kind="task.kind" /><strong :title="task.name" dir="auto">{{ task.name }}</strong>
      </div>
      <div class="detail-progress" :class="[task.status, { warning: hasWarning(task) }]">
        <b>{{ t(statuses[task.status]) }}</b
        ><span>{{ percent(task) }}%</span>
        <div class="progress"><i :style="{ width: percent(task) + '%' }"></i></div>
      </div>
    </header>
    <div
      class="detail-tabs"
      role="tablist"
      ref="bar"
      @keydown.left.prevent="cycle(-1)"
      @keydown.right.prevent="cycle(1)"
    >
      <button
        v-for="key in options"
        :id="'detail-' + key"
        :key="key"
        role="tab"
        aria-controls="detail-body"
        :aria-selected="tab === key"
        :tabindex="tab === key ? 0 : -1"
        @click="choose(key)"
      >
        {{ t(tabs[key]) }}
      </button>
    </div>
    <div class="detail-body" ref="body" id="detail-body" role="tabpanel" :aria-labelledby="'detail-' + tab">
      <template v-if="tab === 'info'">
        <TaskNotice :task="task" />
        <div class="detail-rates">
          <div>
            <span class="down"><ArrowDown :size="15" />{{ t('下载速度') }}</span
            ><strong>{{ rateText(task.down) }}</strong>
          </div>
          <div>
            <span class="up"><ArrowUp :size="15" />{{ t('上传速度') }}</span
            ><strong>{{ rateText(task.up) }}</strong>
          </div>
        </div>
        <dl>
          <dt>{{ t('已下载') }}</dt>
          <dd>{{ sizeText(task.done) }} / {{ sizeText(task.size) }}</dd>
          <dt>{{ t('已上传') }}</dt>
          <dd>{{ sizeText(task.sent) }}</dd>
          <dt>{{ t('分享率') }}</dt>
          <dd>{{ ratioText(task) }}</dd>
          <dt>{{ t('剩余时间') }}</dt>
          <dd>{{ duration(remaining(task)) }}</dd>
          <template v-if="task.status === 'checking'"
            ><dt>{{ t('校验进度') }}</dt>
            <dd>{{ Math.round((task.verified || 0) * 100) }}%</dd></template
          >
          <dt>{{ t('已连接节点') }}</dt>
          <dd>{{ task.peers }}</dd>
          <template v-if="capabilities.labels"
            ><dt>{{ t('标签') }}</dt>
            <dd>{{ labelsOf(task).join(' · ') || '—' }}</dd></template
          >
          <template v-for="entry in speeds" :key="entry.label"
            ><dt>{{ t(entry.label) }}</dt>
            <dd>{{ entry.value }}</dd></template
          >
          <template v-if="capabilities.sequentialDownload"
            ><dt>{{ t('顺序下载') }}</dt>
            <dd>{{ task.sequential ? t('开启') : t('关闭') }}</dd></template
          >
          <template v-if="capabilities.bandwidthGroups"
            ><dt>{{ t('带宽分组') }}</dt>
            <dd>{{ task.group || t('未分组') }}</dd></template
          >
          <dt>{{ t('下载目录') }}</dt>
          <dd dir="auto">{{ task.directory }}</dd>
          <dt>Hash</dt>
          <dd class="hash" dir="ltr">{{ task.hash }}</dd>
        </dl>
        <div class="detail-actions">
          <button :disabled="blocked" @click="emit('action', 'rename')"><Pencil />{{ t('重命名') }}</button>
          <button :disabled="blocked" @click="emit('action', 'location')">
            <FolderInput />{{ t('修改位置') }}
          </button>
          <button :disabled="blocked" @click="emit('action', 'limits')"><Gauge />{{ t('限速') }}</button>
          <button :disabled="blocked" @click="emit('action', 'verify')"><ListChecks />{{ t('校验') }}</button>
          <button v-if="capabilities.labels" :disabled="blocked" @click="emit('action', 'label')">
            <Tag />{{ t('设置标签') }}
          </button>
          <button v-if="capabilities.sequentialDownload" :disabled="blocked" @click="emit('action', 'sequential')">
            <ListOrdered />{{ t('顺序下载') }}
          </button>
          <button v-if="capabilities.bandwidthGroups" :disabled="blocked" @click="emit('action', 'group')">
            <Network />{{ t('带宽分组') }}
          </button>
        </div>
      </template>
      <FilePanel v-else-if="tab === 'files'" :task="task" :key="task.hash" ref="panel" />
      <TrackerPanel v-else-if="tab === 'trackers'" :hash="task.hash!" :key="task.hash" ref="panel" />
      <PeerPanel v-else-if="tab === 'peers'" :hash="task.hash!" :key="task.hash" />
      <PiecePanel v-else-if="tab === 'pieces'" :hash="task.hash!" :key="task.hash" />
    </div>
    <footer v-if="tab === 'info'">
      <button :disabled="blocked" class="danger" @click="emit('action', 'delete')">
        <Trash2 :size="16" />{{ t('移除任务') }}
      </button>
      <div class="spacer"></div>
      <button :disabled="blocked" class="primary" @click="emit('action', active(task) ? 'pause' : 'start')">
        <component :is="active(task) ? Pause : Play" :size="15" />{{ active(task) ? t('暂停') : t('开始') }}
      </button>
    </footer>
  </section>
</template>
