<script setup lang="ts">
import { t as tr } from './i18n'
import { computed, ref, watch } from 'vue'
import { online } from './remote'
import { ArrowDown, ArrowUp } from '@lucide/vue'

const props = defineProps<{ down: number; up: number; tick: number }>()
const series = [
  { key: 'down', text: '下载速度', icon: ArrowDown },
  { key: 'up', text: '上传速度', icon: ArrowUp },
] as const
// Past traffic for the minute before opening the demo, followed by live samples.
const past = ref(
  online
    ? []
    : [
        14, 17, 15, 22, 24, 21, 27, 35, 31, 32, 23, 21, 25, 20, 29, 31, 26, 28, 37, 34, 27, 21, 22, 26, 23, 30, 27,
        34, 30, 28,
      ].map((down, i) => ({
        down,
        up: [4, 6, 5, 7, 10, 8, 9, 13, 10, 6, 7, 9, 8, 11, 7, 6, 9, 7, 11, 13, 10, 6, 5, 9, 8, 12, 9, 8, 6, 7][i],
      })),
)
if (!online) past.value.push({ down: props.down, up: props.up })
// Do not draw activity before the first live sample or across a background pause.
let lastSample = 0
watch(
  () => props.tick,
  () => {
    const now = Date.now()
    if (online && now - lastSample > 5000) {
      past.value = []
      hover.value = null
    }
    past.value = [...past.value.slice(-30), { down: props.down, up: props.up }]
    lastSample = now
  },
)
const samples = computed(() => [...past.value.slice(0, -1), { down: props.down, up: props.up }])
const offset = computed(() => 31 - samples.value.length)
const max = computed(
  () => Math.max(online ? 0.1 : 40, ...samples.value.flatMap((item) => [item.down, item.up])) * 1.06,
)
const hover = ref<number | null>(null)
const focus = computed(() => (hover.value === null ? null : samples.value[hover.value - offset.value]))
const lines = computed(() =>
  series.map(({ key }) => {
    const y = samples.value.map((v) => 96 - (v[key] * 92) / max.value)
    let path = 'M' + offset.value * 20 + ',' + y[0]
    for (let i = 1; i < y.length; i++) {
      const x = (i + offset.value) * 20
      const a = y[i - 1]
      const b = y[i]
      path += ` C` + (x - 13) + ',' + a + ' ' + (x - 7) + ',' + b + ' ' + x + ',' + y[i]
    }
    return { key, path, y }
  }),
)
function inspect(e: PointerEvent) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  hover.value = Math.min(30, Math.max(offset.value, Math.round(((e.clientX - rect.left) / rect.width) * 30)))
}
</script>

<template>
  <section class="traffic" :aria-label="tr('最近一分钟传输速度')">
    <div class="totals">
      <div v-for="s in series" :key="s.key" :class="['metric', s.key]">
        <span
          ><i><component :is="s.icon" :size="15" :stroke-width="2.6" /></i>{{ tr(s.text) }}</span
        >
        <div>
          <b>{{ props[s.key].toFixed(2) }}</b> MB/s
        </div>
      </div>
    </div>
    <div class="plot" @pointermove="inspect" @pointerleave="hover = null">
      <svg viewBox="0 0 600 98" preserveAspectRatio="none" role="img" :aria-label="tr('下载和上传速度趋势')">
        <defs>
          <linearGradient v-for="s in series" :key="s.key" :id="s.key" x2="0" y2="1" :class="s.key">
            <stop stop-color="currentColor" stop-opacity=".24" />
            <stop offset="1" stop-color="currentColor" stop-opacity=".015" />
          </linearGradient>
        </defs>
        <path
          v-for="y in [8, 37, 66, 96]"
          :key="y"
          :d="'M0,' + y + 'h600'"
          stroke="var(--border)"
          :stroke-dasharray="y === 96 ? '0' : '3 4'"
          vector-effect="non-scaling-stroke"
        />
        <g v-for="line in lines" :key="line.key" :class="line.key">
          <path :d="line.path + ' L600,97 H' + offset * 20 + 'Z'" :fill="'url(#' + line.key + ')'" />
          <path
            :d="line.path"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linecap="round"
            fill="none"
            vector-effect="non-scaling-stroke"
          />
        </g>
        <path v-if="hover !== null" :d="'M' + hover * 20 + ',0v96'" stroke="var(--muted)" stroke-dasharray="3 3" />
      </svg>
      <i
        v-for="line in lines"
        :key="line.key"
        :class="['point', line.key]"
        :style="{
          top: (line.y[(focus ? hover! : 30) - offset] / 98) * 100 + '%',
          left: ((focus ? hover! : 30) / 30) * 100 + '%',
        }"
      />
      <div class="axis">
        <span v-for="n of [60, 45, 30, 15, 0]" :key="n">{{ n ? tr('{0} 秒前', n) : tr('现在') }}</span>
      </div>
      <div
        v-if="focus && hover !== null"
        class="tip"
        :style="{ left: Math.min(88, Math.max(12, (hover / 30) * 100)) + '%' }"
      >
        {{ hover === 30 ? tr('现在') : tr('{0} 秒前', (30 - hover) * 2) }}
        <span v-for="s in series" :key="s.key"
          ><component :is="s.icon" :class="s.key" :size="14" />{{ focus[s.key].toFixed(2) }} MB/s</span
        >
      </div>
    </div>
  </section>
</template>
