<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RefreshCw, ChevronLeft, ChevronRight } from '@lucide/vue'
import { api } from './client'
import { t } from './i18n'
import { useResource } from './resource'

const props = defineProps<{ hash: string }>()
const { data, loading, error, reload } = useResource(() => api().pieces.read(props.hash))
const page = ref(0)
const filter = ref('all')
const size = 32
const legend = { owned: '已下载', available: '可下载', absent: '暂无来源' }
const indexes = computed(() => {
  const values = data.value?.availability
  if (!values || filter.value === 'all') return
  const selected: number[] = []
  values.forEach((value, index) => {
    if (filter.value === 'missing' ? value >= 0 : value === 0) selected.push(index)
  })
  return selected
})
const pages = computed(() => Math.ceil((indexes.value?.length ?? data.value?.availability.length ?? 0) / size))
watch([data, filter], () => {
  page.value = 0
})
function go(index: number) {
  filter.value = 'all'
  page.value = Math.floor(index / size)
}
const items = computed(() => {
  const map = data.value
  if (!map) return []
  const from = page.value * size
  const positions =
    indexes.value?.slice(from, from + size) ?? map.availability.slice(from, from + size).map((_, i) => i + from)
  return positions.map((index) => ({ index, value: map.availability[index], files: map.filesAt?.(index) }))
})
</script>
<template>
  <div class="detail-stack">
    <div class="line-controls">
      <h3>{{ t('分片分布') }} · {{ data?.availability.length ?? '—' }}</h3>
      <div class="spacer"></div>
      <button class="edit-link" :disabled="loading" @click="reload">
        <RefreshCw :size="14" />{{ t('刷新') }}
      </button>
    </div>
    <p role="alert" v-if="error" class="validation">{{ error }}</p>
    <p class="muted" v-else-if="!data">{{ t('正在读取…') }}</p>
    <template v-if="data">
      <div class="piece-key">
        <span v-for="(name, key) in legend" :key="key"><i :class="key"></i>{{ t(name) }} {{ data[key] }}</span>
      </div>
      <div class="piece-matrix" :aria-label="t('分片分布')">
        <button
          v-for="block in data.blocks"
          :key="block.start"
          :disabled="filter !== 'all'"
          @click="go(block.start)"
          :title="
            t(
              '分片 {0}–{1}，已下载 {2}，可下载 {3}，暂无来源 {4}',
              block.start + 1,
              block.end,
              block.owned,
              block.available,
              block.absent,
            )
          "
          :aria-label="t('跳至分片 {0}', block.start + 1)"
        >
          <i v-for="(_, key) in legend" :key="key" :class="key" :style="{ flex: block[key] }"></i>
        </button>
      </div>
      <p v-if="data.paused" class="muted">{{ t('已暂停的任务没有活动连接，来源数可能为零。') }}</p>
      <div class="line-controls">
        <select v-model="filter" :aria-label="t('筛选分片')">
          <option value="all">{{ t('全部分片') }}</option>
          <option value="missing">{{ t('未下载') }}</option>
          <option value="absent">{{ t('暂无来源') }}</option>
        </select>
        <div class="spacer"></div>
        <div class="pager" v-if="pages > 1">
          <button class="icon" :aria-label="t('上一页')" :disabled="page === 0" @click="page--">
            <ChevronLeft /></button
          >{{ page + 1 }} / {{ pages
          }}<button class="icon" :aria-label="t('下一页')" :disabled="page + 1 >= pages" @click="page++">
            <ChevronRight />
          </button>
        </div>
      </div>
      <p v-if="!items.length" class="muted">{{ t('没有匹配的分片') }}</p>
      <div class="piece-entry" v-for="item in items" :key="item.index">
        <span>#{{ item.index + 1 }}</span>
        <div class="path" v-if="item.files?.length">
          <span dir="auto">{{ item.files[0].name }} {{ item.files[0].skipped ? t('已跳过') : '' }}</span>
          <details v-if="item.files.length > 1">
            <summary>{{ t('另有 {0} 个文件', item.files.length - 1) }}</summary>
            <span v-for="file in item.files.slice(1)" :key="file.name"
              >{{ file.name }} {{ file.skipped ? t('已跳过') : '' }}</span
            >
          </details>
        </div>
        <span v-else></span>
        <span :class="item.value < 0 ? 'up' : item.value ? 'down' : 'muted'">{{
          item.value < 0 ? t('已下载') : item.value ? t('{0} 个来源', item.value) : t('暂无来源')
        }}</span>
      </div>
    </template>
  </div>
</template>
