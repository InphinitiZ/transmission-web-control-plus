<script setup lang="ts">
import { computed } from 'vue'
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpNarrowWide,
  ArrowUpDown,
  ChevronDown,
  RotateCcw,
} from '@lucide/vue'
import { t } from './i18n'
import { keys, columns, changeRule, type Key, type Rule, type Sorting } from './sorting'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const sort = defineModel<Sorting>({ required: true })
const levels = { primary: '优先按', secondary: '再按' }
const direction = (rule?: Rule) => t(rule?.descending ? '降序' : '升序')
const title = computed(() => {
  const { primary, secondary, pinIssues } = sort.value
  const parts = [primary, secondary].flatMap((r) => (r ? [t(columns[r.key]) + ' ' + direction(r)] : []))
  if (pinIssues) parts.unshift(t('警告和错误置顶'))
  return parts.join(' · ') || t('排序')
})
function choose(level: keyof typeof levels, event: Event) {
  const key = (event.target as HTMLSelectElement).value as Key
  const descending = !['name', 'status', 'directory', 'queue', 'eta'].includes(key)
  sort.value = changeRule(sort.value, level, key ? { key, descending } : undefined)
}
function reverse(level: keyof typeof levels) {
  const rule = sort.value[level]
  if (rule) sort.value = changeRule(sort.value, level, { ...rule, descending: !rule.descending })
}
</script>

<template>
  <div class="anchor">
    <button
      class="tool sort-tool"
      :class="{ highlight: sort.primary || sort.pinIssues }"
      :aria-label="t('排序')"
      :aria-expanded="open"
      :title="title"
      @click="emit('toggle')"
    >
      <component
        :is="sort.primary ? (sort.primary.descending ? ArrowDownWideNarrow : ArrowUpNarrowWide) : ArrowUpDown"
      />
      <span>{{ sort.primary ? t(columns[sort.primary.key]) : t('排序') }}</span>
      <ChevronDown :size="14" />
    </button>
    <div v-if="open" class="popup sort-menu" role="group" :aria-label="t('排序')">
      <div v-for="(label, level) in levels" :key="level" class="sort-rule">
        <label>
          {{ t(label) }}
          <select
            :aria-label="t(label)"
            :value="sort[level]?.key || ''"
            :disabled="level === 'secondary' && !sort.primary"
            @change="choose(level, $event)"
          >
            <option value="">{{ level === 'primary' ? t('默认顺序') : t('无') }}</option>
            <template v-for="key in keys" :key="key">
              <option v-if="level === 'primary' || key !== sort.primary?.key" :value="key">
                {{ t(columns[key]) }}
              </option>
            </template>
          </select>
        </label>
        <button
          :disabled="!sort[level]"
          :aria-label="t(label) + ' · ' + direction(sort[level])"
          :title="sort[level] ? t('切换为{0}', t(sort[level]?.descending ? '升序' : '降序')) : undefined"
          @click="reverse(level)"
        >
          <component :is="sort[level]?.descending ? ArrowDown : ArrowUp" :size="14" />{{ direction(sort[level]) }}
        </button>
      </div>
      <label>
        <input
          type="checkbox"
          :checked="sort.pinIssues"
          @change="sort = { ...sort, pinIssues: !sort.pinIssues }"
        />
        {{ t('警告和错误置顶') }}
      </label>
      <div class="line">
        <button @click="sort = { pinIssues: false }"><RotateCcw />{{ t('恢复默认排序') }}</button>
        <button class="primary" @click="emit('toggle')">{{ t('完成') }}</button>
      </div>
    </div>
  </div>
</template>
