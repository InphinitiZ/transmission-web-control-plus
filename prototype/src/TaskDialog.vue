<script setup lang="ts">
import { t as tr } from './i18n'
import { computed, onMounted, ref } from 'vue'
import { X, Play, Pause, Trash2, FileUp, Check, Tag, CircleAlert, Info } from '@lucide/vue'
import {
  type Task,
  type Action,
  colors,
  percent,
  ratioText,
  labelsOf,
  hostsOf,
  sizeText,
  statuses,
  rateText,
  duration,
  remaining,
  active,
  hasWarning,
} from './tasks'
import { online, type Addition, type LimitsChange } from './remote'
import FileIcon from './FileIcon.vue'
import TaskNotice from './TaskNotice.vue'

const props = defineProps<{
  type: 'info' | 'create' | 'add' | 'label' | 'delete' | 'settings' | 'limits' | 'verify'
  canLabel: boolean
  canAddLabel: boolean
  blocked: boolean
  targets: Task[]
  labels: { name: string; color: string }[]
}>()
const emit = defineEmits<{
  close: []
  action: [action: Action]
  create: [name: string, color: string]
  add: [data: Addition]
  confirm: [args: LimitsChange]
  assign: [name: string, remove: boolean]
  remove: []
  reset: []
}>()
const live = defineModel<boolean>('live', { required: true })
const dense = defineModel<boolean>('dense', { required: true })
const modal = ref<HTMLDialogElement>()
const input = ref('')
const label = ref(!online && props.targets.length === 1 ? props.targets[0].label : '')
const color = ref(colors[0])
const start = ref(true)
const first = computed(() => props.targets[0])
const removing = ref(false)
const directions = { download: '下载', upload: '上传' }
const modes = ref({ download: '', upload: '' })
const rates = ref({
  download: props.targets[0]?.speed?.downloadLimit || 100,
  upload: props.targets[0]?.speed?.uploadLimit || 100,
})
const limits = computed(() => {
  const args: LimitsChange = {}
  for (const d of ['download', 'upload'] as const) {
    if (!modes.value[d]) continue
    const enabled = modes.value[d] === 'set'
    args[(d + 'Limited') as 'uploadLimited' | 'downloadLimited'] = enabled
    if (enabled) {
      const value = rates.value[d]
      if (!Number.isSafeInteger(value) || value < 1 || value > 2147483) return
      args[(d + 'Limit') as 'uploadLimit' | 'downloadLimit'] = value
    }
  }
  if (Object.keys(args).length) return args
})
const primaryText = {
  verify: '确认校验',
  limits: '保存限速',
  add: '添加任务',
  delete: '确认移除',
  label: '保存',
  create: '创建',
  settings: '完成',
  info: '',
}
const title = {
  verify: '校验本地数据',
  limits: '任务限速',
  info: '任务详情',
  add: '添加任务',
  label: '设置标签',
  create: '新建标签',
  delete: '移除任务',
  settings: '偏好设置',
}
const duplicate = computed(() => props.labels.some((tag) => tag.name === input.value.trim()))
const sampleName = computed(() => {
  const v = input.value.trim()
  try {
    const url = new URL(v)
    if (url.protocol === 'magnet:') return url.searchParams.get('dn') || tr('新磁力任务')
    if (['http:', 'https:'].includes(url.protocol))
      return decodeURIComponent(url.pathname.split('/').at(-1) || tr('新下载任务'))
    return ''
  } catch {
    return v.includes('://') ? '' : v
  }
})
onMounted(() => modal.value?.showModal())
function fileChanged(event: Event) {
  const picker = event.target as HTMLInputElement
  const chosen = picker.files?.[0]
  if (!chosen) return
  input.value = chosen.name.replace(/\.torrent$/i, '')
  picker.value = ''
}
function submit() {
  if (props.blocked && props.type !== 'settings') return
  switch (props.type) {
    case 'create':
      if (input.value.trim() && !duplicate.value) emit('create', input.value.trim(), color.value)
      return
    case 'add':
      if (sampleName.value)
        emit('add', {
          source: sampleName.value,
          label: label.value,
          start: start.value,
        })
      return
    case 'verify':
      emit('confirm', {})
      return
    case 'limits':
      if (limits.value) emit('confirm', limits.value)
      return
    case 'label':
      if (!online || label.value) emit('assign', label.value, removing.value)
      return
    case 'delete':
      emit('remove')
      return
    default:
      emit('close')
  }
}
</script>

<template>
  <dialog
    ref="modal"
    :class="{ drawer: type === 'info' }"
    aria-labelledby="dialog-title"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <form @submit.prevent="submit">
      <header>
        <h2 id="dialog-title">{{ tr(title[type]) }}</h2>
        <button type="button" class="icon" @click="emit('close')" :aria-label="tr('关闭')"><X /></button>
      </header>
      <div class="modal-content">
        <template v-if="type === 'add'">
          <label class="field"
            >{{ tr('任务名称或链接') }}
            <input
              v-model="input"
              autofocus
              :placeholder="tr('输入示例名称、磁力链接或种子网址')"
              maxlength="2048"
              autocomplete="off"
            />
          </label>
          <p v-if="input.trim() && !sampleName" class="validation">
            {{ tr('请填写有效的磁力链接或 HTTP(S) 网址。') }}
          </p>
          <label class="drop"
            ><FileUp :size="21" />{{ tr('选择 .torrent 文件') }}
            <input type="file" accept=".torrent" @change="fileChanged" />
          </label>
          <label v-if="canAddLabel" class="field"
            >{{ tr('标签') }}
            <select v-model="label">
              <option value="">{{ tr('无标签') }}</option>
              <option v-for="tag in labels" :key="tag.name">{{ tag.name }}</option>
            </select>
          </label>
          <label class="choice"><input type="checkbox" v-model="start" />{{ tr('添加后立即开始') }}</label>
          <p class="notice">
            <Info />{{ tr('仅提取名称创建模拟任务，不读取文件内容或访问链接。刷新页面后恢复示例数据。') }}
          </p>
        </template>
        <template v-else-if="type === 'info' && first">
          <div class="task-title"><FileIcon :kind="first.kind" />{{ first.name }}</div>
          <div :class="[first.status, { warning: hasWarning(first) }]" class="detail-progress">
            <b>{{ tr(statuses[first.status]) }}</b
            ><span>{{ percent(first) }}%</span>
            <div class="progress"><i :style="{ width: percent(first) + '%' }"></i></div>
          </div>
          <TaskNotice :task="first" />
          <p v-if="!online && first.status === 'error'" class="notice">
            <CircleAlert />{{ tr('示例错误 · Tracker 连接超时，点击开始可重试。') }}
          </p>
          <dl>
            <template v-if="first.status === 'checking' && first.verified !== undefined">
              <dt>{{ tr('校验进度') }}</dt>
              <dd>{{ Math.round(first.verified * 100) }}%</dd>
            </template>
            <dt>{{ tr('已下载') }}</dt>
            <dd>{{ sizeText(first.done) }} / {{ sizeText(first.size) }}</dd>
            <dt>{{ tr('下载速度') }}</dt>
            <dd class="down">{{ rateText(first.down) }}</dd>
            <dt>{{ tr('上传速度') }}</dt>
            <dd class="up">{{ rateText(first.up) }}</dd>
            <dt>{{ tr('剩余时间') }}</dt>
            <dd>{{ duration(remaining(first)) }}</dd>
            <dt>{{ tr('分享率') }}</dt>
            <dd>{{ ratioText(first) }}</dd>
            <dt>{{ tr('已连接节点') }}</dt>
            <dd>{{ active(first) ? first.peers : 0 }}</dd>
            <dt>Tracker</dt>
            <dd>{{ hostsOf(first).join('、') || '—' }}</dd>
            <dt>{{ tr('下载目录') }}</dt>
            <dd>{{ first.directory }}</dd>
            <template v-if="first.speed">
              <dt>{{ tr('下载限速') }}</dt>
              <dd>{{ first.speed.downloadLimited ? first.speed.downloadLimit + ' kB/s' : tr('不限速') }}</dd>
              <dt>{{ tr('上传限速') }}</dt>
              <dd>{{ first.speed.uploadLimited ? first.speed.uploadLimit + ' kB/s' : tr('不限速') }}</dd>
            </template>
            <dt v-if="canLabel">{{ tr('标签') }}</dt>
            <dd v-if="canLabel">
              <button type="button" :disabled="blocked" class="edit-link" @click="emit('action', 'label')">
                <Tag :size="14" />{{ labelsOf(first).join('、') || tr('添加标签') }}
              </button>
            </dd>
          </dl>
        </template>
        <template v-else-if="type === 'create'">
          <label v-if="canAddLabel" class="field"
            >{{ tr('标签名称')
            }}<input v-model="input" autofocus maxlength="20" :placeholder="tr('例如：纪录片')" autocomplete="off"
          /></label>
          <p v-if="online" class="notice">
            <Info />{{ tr('分配给任务后，标签才会保存到服务端。颜色只在本页生效。') }}
          </p>
          <p v-if="duplicate" class="validation">{{ tr('这个标签已存在') }}</p>
          <div class="field">
            {{ tr('标签颜色') }}
            <div class="swatches">
              <button
                v-for="(c, i) of colors"
                :key="c"
                type="button"
                :style="{ background: c }"
                :aria-label="tr('颜色 {0}', i + 1)"
                :aria-pressed="color === c"
                @click="color = c"
              >
                <Check v-if="color === c" :size="16" />
              </button>
            </div>
          </div>
        </template>
        <template v-else-if="type === 'settings'">
          <label class="choice"><input type="checkbox" v-model="live" />{{ tr('自动更新模拟速度和进度') }}</label>
          <label class="choice desktop-only"><input type="checkbox" v-model="dense" />{{ tr('紧凑列表') }}</label>
          <p class="notice">
            <Info />{{
              tr('Transmission Plus 2.0 交互原型。数据仅在本页模拟，不会连接 Transmission 或修改实际下载。')
            }}
          </p>
          <button v-if="!online" type="button" class="secondary" @click="emit('reset')">
            {{ tr('恢复初始模拟数据') }}
          </button>
        </template>
        <template v-else>
          <p>{{ tr(title[type]) }} · {{ tr('已选 {0} 个任务', targets.length) }}</p>
          <ul>
            <li v-for="t in targets.slice(0, 50)" :key="t.id">{{ t.name }}</li>
            <li v-if="targets.length > 50">{{ tr('另有 {0} 个任务', targets.length - 50) }}</li>
          </ul>
          <template v-if="type === 'limits'">
            <div class="limits" v-for="(name, key) in directions" :key="key">
              <label class="field"
                >{{ tr(name + '限速') }}
                <select v-model="modes[key]" :aria-label="tr(name + '限速')">
                  <option value="">{{ tr('保持不变') }}</option>
                  <option value="set">{{ tr('限制') }}</option>
                  <option value="off">{{ tr('不限速') }}</option>
                </select>
              </label>
              <label class="field" v-if="modes[key] === 'set'"
                >{{ tr(name + '上限 (kB/s)') }}
                <input type="number" min="1" max="2147483" required v-model.number="rates[key]" />
              </label>
            </div>
          </template>
          <p v-if="type === 'verify'" class="notice">
            <Info />{{ tr('校验时可能暂停传输，并占用磁盘读取带宽。') }}
          </p>
          <label v-if="type === 'label' && online" class="choice"
            ><input type="checkbox" v-model="removing" />{{ tr('从任务中移除所选标签') }}</label
          >
          <label v-if="type === 'label'" class="field"
            >{{ online ? (removing ? tr('移除标签') : tr('追加标签')) : tr('替换当前标签') }}
            <select v-model="label">
              <option value="">{{ tr('无标签') }}</option>
              <option v-for="tag in labels" :key="tag.name">{{ tag.name }}</option>
            </select>
          </label>
          <p v-if="type === 'label' && online && !labels.length" class="notice">
            {{ tr('请先从侧栏新建标签。') }}
          </p>
          <p v-if="type === 'delete' && online" class="notice">
            <Info />{{ tr('将从 Transmission 移除任务，保留本地文件。') }}
          </p>
          <p v-if="type === 'delete' && !online" class="notice">
            <Info />{{ tr('只移除本页中的模拟任务，不会删除任何文件。') }}
          </p>
        </template>
      </div>
      <footer v-if="type === 'info' && first">
        <button type="button" class="danger" :disabled="blocked" @click="emit('action', 'delete')">
          <Trash2 />{{ tr('移除') }}
        </button>
        <button
          type="button"
          class="secondary"
          :disabled="blocked"
          @click="emit('action', active(first) ? 'pause' : 'start')"
        >
          <component :is="active(first) ? Pause : Play" />{{ active(first) ? tr('暂停') : tr('开始') }}
        </button>
      </footer>
      <footer v-else>
        <button type="button" v-if="type !== 'settings'" class="secondary" @click="emit('close')">
          {{ tr('取消') }}
        </button>
        <button
          type="submit"
          class="primary"
          :disabled="
            (blocked && type !== 'settings') ||
            (type === 'limits' && !limits) ||
            (type === 'label' && online && !label) ||
            (type === 'add' && !sampleName) ||
            (type === 'create' && (duplicate || !input.trim()))
          "
        >
          {{ tr(primaryText[type]) }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
