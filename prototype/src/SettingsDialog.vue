<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { Gauge, Download, Upload, Network, Monitor, Globe, RefreshCw } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import BandwidthGroups from './BandwidthGroups.vue'
import { release, useConnection } from './remote'
import { t, describe, locale, languages } from './i18n'
import { available, changes, displayTime, valid, saveConfiguration, inactive, type Field } from './session'
import { api, type Params, type Ports } from './client'

const props = defineProps<{ initialGroups?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dense = defineModel<boolean>('dense', { required: true })
const dark = defineModel<boolean>('dark', { required: true })
const graph = defineModel<boolean>('graph', { required: true })
const { capabilities, auto, blocked, busy, write, version, protocol } = useConnection()
const tabs = {
  ui: ['界面', Monitor],
  downloads: ['下载', Download],
  speed: ['限速', Gauge],
  seeding: ['做种', Upload],
  network: ['网络', Globe],
  groups: ['分组', Network],
} as const
const active = ref<keyof typeof tabs>(props.initialGroups ? 'groups' : 'ui')
const remote = computed(() => active.value !== 'ui' && active.value !== 'groups')
const languagesAvailable = Object.entries(languages)
const groups = ref<InstanceType<typeof BandwidthGroups>>()
const baseline = shallowRef<Params>()
const draft = ref<Params>({})
const error = ref('')
const status = ref('')
const loading = ref(false)
const testing = ref(false)
const ports = ref<Ports>()
const testError = ref('')
const fields = computed(() => (baseline.value ? available(baseline.value, capabilities.value) : []))
const edits = computed(() => changes(fields.value, baseline.value || {}, draft.value))
const section = computed(() => fields.value.filter((field) => field.section === active.value))
const invalid = computed(() =>
  fields.value.filter(
    (f) =>
      !inactive(f, draft.value) &&
      !valid(f, draft.value[f.key]) &&
      (edits.value.includes(f) || edits.value.some((e) => e.key === f.requires || e.key === f.unless)),
  ),
)
const locked = computed(() => busy.value || loading.value || testing.value)
const days = ['日', '一', '二', '三', '四', '五', '六']
const portResult: Record<string, string> = {
  open: '开放',
  closed: '未开放',
  noResponse: '无响应',
  auth: '认证失败',
  offline: '连接失败',
  invalid: '响应无效',
  failed: '测试失败',
}
function discard() {
  return !edits.value.length || window.confirm(t('有未保存的修改，确定放弃吗？'))
}
function leaveGroup() {
  return !groups.value?.dirty || window.confirm(t('有未保存的修改，确定放弃吗？'))
}
function close() {
  if (locked.value || !leaveGroup() || !discard()) return
  emit('close')
}
function choose(tab: keyof typeof tabs) {
  if (locked.value || tab === active.value || !leaveGroup()) return
  if ((tab === 'ui' || tab === 'groups') && edits.value.length) {
    if (!discard()) return
    draft.value = { ...baseline.value }
  }
  active.value = tab
  if (remote.value && !baseline.value) void load()
}
watch(
  active,
  () => {
    status.value = ''
    document.querySelector('.settings-tabs')?.parentElement?.scrollTo(0, 0)
  },
  { flush: 'post' },
)
function reset(session: Params) {
  baseline.value = session
  draft.value = { ...session }
  testError.value = ''
  ports.value = undefined
}
async function load() {
  if (loading.value || !discard()) return
  loading.value = true
  status.value = error.value = ''
  try {
    const data = await api().rpc('session-get')
    if (!Number.isInteger(data['rpc-version'])) throw Error('invalid')
    reset(data)
  } catch (e) {
    error.value = describe(e)
  } finally {
    loading.value = false
  }
}
function edit(f: Field, event: Event) {
  const input = event.target as HTMLInputElement
  const key = f.key
  switch (f.kind) {
    case 'number':
      draft.value[key] = input.valueAsNumber
      break
    case 'toggle':
      draft.value[key] = input.checked
      break
    case 'time':
      draft.value[key] = input.valueAsNumber / 60000
      break
    case 'choice':
      draft.value[key] = key === 'preferred_transports' ? input.value.split(',') : input.value
      break
    default:
      draft.value[key] = input.value
  }
  status.value = ''
}
function toggleDay(key: string, i: number) {
  draft.value[key] = Number(draft.value[key]) ^ (1 << i)
  status.value = ''
}
async function save() {
  if (!baseline.value || invalid.value.length || !edits.value.length || locked.value || blocked.value) return
  error.value = status.value = ''
  try {
    const saved = await write((c) => saveConfiguration(c, baseline.value!, draft.value))
    reset(saved)
    status.value = t('已保存并核对服务端设置')
  } catch (e) {
    error.value = describe(e)
  }
}
async function testPorts(choice: string) {
  if (locked.value || blocked.value) return
  testing.value = true
  testError.value = ''
  ports.value = undefined
  try {
    ports.value = await api().network.testPorts(choice, undefined, capabilities.value.portByProtocol)
  } catch (e) {
    testError.value = describe(e)
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <DialogShell :title="t('偏好设置')" :locked="locked" wide @close="close">
    <nav class="settings-tabs" :aria-label="t('设置分类')">
      <template v-for="(item, key) of tabs" :key="key">
        <button
          v-if="key !== 'groups' || capabilities.bandwidthGroups"
          :disabled="locked"
          :aria-pressed="key === active"
          @click="choose(key)"
        >
          <component :is="item[1]" :size="16" />{{ t(item[0]) }}<i v-if="edits.some((f) => f.section === key)"></i>
        </button>
      </template>
    </nav>
    <div v-if="active === 'ui'" class="detail-stack interface-options">
      <label class="field"
        >{{ t('界面语言') }}
        <select v-model="locale">
          <option v-for="[key, name] of languagesAvailable" :key="key" :value="key">{{ name }}</option>
        </select>
      </label>
      <label class="choice"><input type="checkbox" v-model="dark" />{{ t('深色模式') }}</label>
      <label class="choice"><input type="checkbox" v-model="graph" />{{ t('显示传输速度图') }}</label>
      <label class="choice"><input type="checkbox" v-model="auto" />{{ t('自动刷新任务（每 2 秒）') }}</label>
      <label class="choice desktop-only"><input type="checkbox" v-model="dense" />{{ t('紧凑列表') }}</label>
      <p class="notice">{{ t('界面偏好只保存在当前浏览器。其他分类的设置可能影响所有客户端。') }}</p>
      <p class="muted">Transmission Plus {{ release }} · Transmission {{ version || '—' }} · {{ protocol }}</p>
    </div>
    <BandwidthGroups v-else-if="active === 'groups'" ref="groups" />
    <template v-else>
      <div class="line-controls settings-status">
        <h3>{{ t('服务端设置') }}</h3>
        <div class="spacer"></div>
        <button class="edit-link" :disabled="locked" @click="load">
          <RefreshCw :size="14" :class="{ spinning: loading }" />{{ t('重新读取') }}
        </button>
      </div>
      <p v-if="loading" class="muted">{{ t('正在读取…') }}</p>
      <p v-else-if="!section.length && !error" class="muted">{{ t('当前服务端没有可用选项') }}</p>
      <div v-if="baseline" class="server-form">
        <div
          v-for="f of section"
          :key="f.key"
          class="setting-row"
          :class="{
            stacked: ['folder', 'days'].includes(f.kind),
            inactive: inactive(f, draft),
            invalid: invalid.includes(f),
          }"
        >
          <label v-if="f.kind === 'toggle'" class="choice">
            <input :disabled="locked" type="checkbox" :checked="!!draft[f.key]" @change="edit(f, $event)" />{{
              t(f.label)
            }}
          </label>
          <template v-else>
            <label :for="'pref-' + f.key">{{ t(f.label) }}</label>
            <template v-if="f.kind === 'days'">
              <div class="days" :aria-label="t(f.label)" role="group">
                <button
                  v-for="(day, i) in days"
                  :key="day"
                  type="button"
                  :aria-pressed="!!(Number(draft[f.key]) & (1 << i))"
                  :disabled="locked || inactive(f, draft)"
                  @click="toggleDay(f.key, i)"
                >
                  {{ t(day) }}
                </button>
              </div>
            </template>
            <select
              v-else-if="f.kind === 'choice'"
              :id="'pref-' + f.key"
              :value="String(draft[f.key])"
              :disabled="locked"
              @change="edit(f, $event)"
            >
              <option v-for="(name, key) in f.options" :value="key" :key="key">{{ t(name) }}</option>
            </select>
            <input
              v-else
              :type="f.kind === 'folder' ? 'text' : f.kind"
              :min="f.min"
              :max="f.max"
              :step="f.step"
              :id="'pref-' + f.key"
              :disabled="locked || inactive(f, draft)"
              :value="f.kind === 'time' ? displayTime(Number(draft[f.key])) : draft[f.key]"
              autocomplete="off"
              @input="edit(f, $event)"
            />
          </template>
        </div>
      </div>
      <div v-if="active === 'network' && baseline" class="port-test detail-stack">
        <p class="muted">
          {{ t('测试服务端当前监听的端口 {0}，不使用未保存的端口。', String(baseline['peer-port'])) }}
        </p>
        <div class="line-controls">
          <button class="secondary" :disabled="blocked || locked" @click="testPorts('all')">
            {{ t('测试端口') }}
          </button>
          <template v-if="capabilities.portByProtocol">
            <button class="secondary" :disabled="blocked || locked" @click="testPorts('ipv4')">IPv4</button>
            <button class="secondary" :disabled="blocked || locked" @click="testPorts('ipv6')">IPv6</button>
          </template>
        </div>
        <p v-if="testing" class="muted">{{ t('正在测试…') }}</p>
        <p v-if="testError" role="alert" class="validation">{{ testError }}</p>
        <p v-for="result in ports?.results" :key="result.family ?? 'port'" role="status">
          {{ result.family?.toUpperCase() }} · {{ ports?.port }} · {{ t(portResult[result.status] || '测试失败') }}
        </p>
      </div>
    </template>
    <template #footer>
      <div class="save-status" v-if="remote">
        <p v-if="error" role="alert" class="validation">{{ error }}</p>
        <p v-else-if="invalid.length" role="alert" class="validation">
          {{ t('请检查 {0}', t(invalid[0].label)) }}
        </p>
        <p v-else-if="status" role="status" class="up">{{ status }}</p>
        <p class="muted" v-else-if="edits.length">{{ t('已修改 {0} 项', edits.length) }}</p>
      </div>
      <button class="secondary" :disabled="locked" @click="close">{{ t('完成') }}</button>
      <button
        v-if="remote"
        class="primary"
        :disabled="locked || blocked || !!invalid.length || !edits.length"
        @click="save"
      >
        {{ t('保存设置') }}
      </button>
    </template>
  </DialogShell>
</template>
