<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { X, Play, Pause, Trash2, FileUp, Check, Tag, CircleAlert, Info } from '@lucide/vue'
import {
  type Task,
  type Action,
  colors,
  percent,
  ratio,
  sizeText,
  statuses,
  rateText,
  duration,
  remaining,
  active,
} from './tasks'
import FileIcon from './FileIcon.vue'

const props = defineProps<{
  type: 'info' | 'create' | 'add' | 'label' | 'delete' | 'settings'
  targets: Task[]
  labels: { name: string; color: string }[]
}>()
const emit = defineEmits<{
  close: []
  action: [action: Action]
  create: [name: string, color: string]
  add: [name: string, label: string, start: boolean]
  assign: [name: string]
  remove: []
  reset: []
}>()
const live = defineModel<boolean>('live', { required: true })
const dense = defineModel<boolean>('dense', { required: true })
const modal = ref<HTMLDialogElement>()
const input = ref('')
const label = ref(props.targets.length === 1 ? props.targets[0].label : '')
const color = ref(colors[0])
const start = ref(true)
const first = computed(() => props.targets[0])
const primaryText = {
  add: '添加任务',
  delete: '确认移除',
  label: '保存',
  create: '创建',
  settings: '完成',
  info: '',
}
const title = {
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
    if (url.protocol === 'magnet:') return url.searchParams.get('dn') || '新磁力任务'
    if (['http:', 'https:'].includes(url.protocol))
      return decodeURIComponent(url.pathname.split('/').at(-1) || '新下载任务')
    return ''
  } catch {
    return v.includes('://') ? '' : v
  }
})
onMounted(() => modal.value?.showModal())
function fileChanged(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) input.value = file.name.replace(/\.torrent$/i, '')
}
function submit() {
  switch (props.type) {
    case 'create':
      if (input.value.trim() && !duplicate.value) emit('create', input.value.trim(), color.value)
      return
    case 'add':
      if (sampleName.value) emit('add', sampleName.value, label.value, start.value)
      return
    case 'label':
      emit('assign', label.value)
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
        <h2 id="dialog-title">{{ title[type] }}</h2>
        <button type="button" class="icon" @click="emit('close')" aria-label="关闭"><X /></button>
      </header>
      <div class="modal-content">
        <template v-if="type === 'add'">
          <label class="field"
            >任务名称或链接
            <input
              v-model="input"
              autofocus
              placeholder="输入示例名称、磁力链接或种子网址"
              maxlength="2048"
              autocomplete="off"
            />
          </label>
          <p v-if="input.trim() && !sampleName" class="validation">请填写任务名称、磁力链接或 HTTP(S) 网址。</p>
          <label class="drop"
            ><FileUp :size="21" />选择 .torrent 文件
            <input type="file" accept=".torrent" @change="fileChanged" />
          </label>
          <label class="field"
            >标签
            <select v-model="label">
              <option value="">无标签</option>
              <option v-for="tag in labels" :key="tag.name">{{ tag.name }}</option>
            </select>
          </label>
          <label class="choice"><input type="checkbox" v-model="start" />添加后立即开始</label>
          <p class="notice"><Info />仅提取名称创建模拟任务，不读取文件内容或访问链接。刷新页面后恢复示例数据。</p>
        </template>
        <template v-else-if="type === 'info' && first">
          <div class="task-title"><FileIcon :kind="first.kind" />{{ first.name }}</div>
          <div :class="first.status" class="detail-progress">
            <b>{{ statuses[first.status] }}</b
            ><span>{{ percent(first) }}%</span>
            <div class="progress"><i :style="{ width: percent(first) + '%' }"></i></div>
          </div>
          <p v-if="first.status === 'error'" class="notice">
            <CircleAlert />示例错误 · Tracker 连接超时，点击开始可重试。
          </p>
          <dl>
            <dt>已下载</dt>
            <dd>{{ sizeText(first.done) }} / {{ sizeText(first.size) }}</dd>
            <dt>下载速度</dt>
            <dd class="down">{{ rateText(first.down) }}</dd>
            <dt>上传速度</dt>
            <dd class="up">{{ rateText(first.up) }}</dd>
            <dt>剩余时间</dt>
            <dd>{{ duration(remaining(first)) }}</dd>
            <dt>分享率</dt>
            <dd>{{ ratio(first).toFixed(2) }}</dd>
            <dt>已连接节点</dt>
            <dd>{{ active(first) ? first.peers : 0 }}</dd>
            <dt>Tracker</dt>
            <dd>{{ first.tracker }}</dd>
            <dt>下载目录</dt>
            <dd>{{ first.directory }}</dd>
            <dt>标签</dt>
            <dd>
              <button type="button" class="edit-link" @click="emit('action', 'label')">
                <Tag :size="14" />{{ first.label || '添加标签' }}
              </button>
            </dd>
          </dl>
        </template>
        <template v-else-if="type === 'create'">
          <label class="field"
            >标签名称<input v-model="input" autofocus maxlength="20" placeholder="例如：纪录片" autocomplete="off"
          /></label>
          <p v-if="duplicate" class="validation">这个标签已存在</p>
          <div class="field">
            标签颜色
            <div class="swatches">
              <button
                v-for="(c, i) of colors"
                :key="c"
                type="button"
                :style="{ background: c }"
                :aria-label="'颜色 ' + (i + 1)"
                :aria-pressed="color === c"
                @click="color = c"
              >
                <Check v-if="color === c" :size="16" />
              </button>
            </div>
          </div>
        </template>
        <template v-else-if="type === 'settings'">
          <label class="choice"><input type="checkbox" v-model="live" />自动更新模拟速度和进度</label>
          <label class="choice desktop-only"><input type="checkbox" v-model="dense" />紧凑列表</label>
          <p class="notice">
            <Info />Transmission Plus 2.0 交互原型。数据仅在本页模拟，不会连接 Transmission 或修改实际下载。
          </p>
          <button type="button" class="secondary" @click="emit('reset')">恢复初始模拟数据</button>
        </template>
        <template v-else>
          <p>
            {{ type === 'delete' ? '确定移除以下' : '为以下' }} {{ targets.length }} 个任务{{
              type === 'delete' ? '？' : '设置标签'
            }}
          </p>
          <ul>
            <li v-for="t in targets" :key="t.id">{{ t.name }}</li>
          </ul>
          <label v-if="type === 'label'" class="field"
            >替换当前标签
            <select v-model="label">
              <option value="">无标签</option>
              <option v-for="tag in labels" :key="tag.name">{{ tag.name }}</option>
            </select>
          </label>
          <p v-else class="notice"><Info />只移除本页中的模拟任务，不会删除任何文件。</p>
        </template>
      </div>
      <footer v-if="type === 'info' && first">
        <button type="button" class="danger" @click="emit('action', 'delete')"><Trash2 />移除</button>
        <button type="button" class="secondary" @click="emit('action', active(first) ? 'pause' : 'start')">
          <component :is="active(first) ? Pause : Play" />{{ active(first) ? '暂停' : '开始' }}
        </button>
      </footer>
      <footer v-else>
        <button type="button" v-if="type !== 'settings'" class="secondary" @click="emit('close')">取消</button>
        <button
          type="submit"
          class="primary"
          :disabled="(type === 'add' && !sampleName) || (type === 'create' && (duplicate || !input.trim()))"
        >
          {{ primaryText[type] }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
