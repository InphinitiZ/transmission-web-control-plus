<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Layers3,
  ArrowDownToLine,
  ArrowUpFromLine,
  CirclePause,
  Clock3,
  CircleAlert,
  Plus,
  HardDrive,
  Globe,
  ChevronDown,
  X,
} from '@lucide/vue'
import { statuses, type Task, type Filter } from './tasks'

const props = defineProps<{
  tasks: Task[]
  labels: { name: string; color: string }[]
  filter: Filter
  open: boolean
}>()
const emit = defineEmits<{ select: [filter: Filter]; create: []; close: [] }>()
const states = [
  ['', '全部任务', Layers3],
  ['downloading', statuses.downloading, ArrowDownToLine],
  ['seeding', statuses.seeding, ArrowUpFromLine],
  ['paused', statuses.paused, CirclePause],
  ['waiting', statuses.waiting, Clock3],
  ['error', statuses.error, CircleAlert],
] as const
const sites = computed(() => [...new Set(props.tasks.map((t) => t.tracker))])
const expanded = ref(true)
function count(type: Filter['type'], value: string) {
  return props.tasks.filter((t) => !value || t[type] === value).length
}
const disk = computed(() => 2.42 + props.tasks.reduce((sum, t) => sum + t.done, 0) / 1024 ** 2)
</script>

<template>
  <aside class="sidebar" :class="{ open }" id="nav">
    <div class="brand">
      <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
        <defs>
          <linearGradient id="logo" x1="0" y1="0" x2=".6" y2="1">
            <stop stop-color="#ff6266" />
            <stop offset="1" stop-color="#e43141" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="10" fill="url(#logo)" />
        <path
          d="M8 10H28M18 10V26M10.5 19L18 26.5L25.5 19"
          fill="none"
          stroke="white"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="3.8"
        />
      </svg>
      Transmission<span>Plus</span>
      <button class="icon mobile-only" aria-label="关闭侧栏" @click="emit('close')"><X /></button>
    </div>
    <nav aria-label="任务分类">
      <h3>任务状态</h3>
      <button
        v-for="[value, text, icon] in states"
        :key="value"
        :aria-current="filter.type === 'status' && filter.value === value"
        @click="emit('select', { type: 'status', value })"
      >
        <component :is="icon" />{{ text }}<small>{{ count('status', value) }}</small>
      </button>
      <h3>
        标签<button class="icon" title="新建标签" aria-label="新建标签" @click="emit('create')">
          <Plus :size="17" />
        </button>
      </h3>
      <button
        v-for="tag in labels"
        :key="tag.name"
        :aria-current="filter.type === 'label' && filter.value === tag.name"
        @click="emit('select', { type: 'label', value: tag.name })"
      >
        <i class="tag-dot" :style="{ background: tag.color }"></i><span>{{ tag.name }}</span
        ><small>{{ count('label', tag.name) }}</small>
      </button>
      <h3 class="site-header">
        <button :aria-expanded="expanded" @click="expanded = !expanded">
          Tracker 站点<ChevronDown :size="16" :class="{ closed: !expanded }" />
        </button>
      </h3>
      <template v-if="expanded">
        <button
          v-for="site of sites"
          :key="site"
          class="site"
          :title="site"
          :aria-current="filter.type === 'tracker' && filter.value === site"
          @click="emit('select', { type: 'tracker', value: site })"
        >
          <Globe :size="16" /><span>{{ site }}</span
          ><small>{{ count('tracker', site) }}</small>
        </button>
        <p v-if="!sites.length" class="empty-sites">暂无站点</p>
      </template>
    </nav>
    <div class="storage">
      <div>
        <HardDrive :size="17" />存储空间<small>{{ Math.round((disk / 4) * 100) }}%</small>
      </div>
      <div class="disk-bar"><i :style="{ width: (disk / 4) * 100 + '%' }"></i></div>
      <span>已用 {{ disk.toFixed(2) }} TB / 4.00 TB</span>
    </div>
    <div class="environment"><i></i>模拟环境 <span>v2.0 预览版</span></div>
  </aside>
</template>
