<script setup lang="ts">
import { CircleAlert, TriangleAlert } from '@lucide/vue'
import { t } from './i18n'
import { hasWarning, type Task } from './tasks'

defineProps<{ task: Task }>()
</script>

<template>
  <p v-if="task.warning" class="notice task-notice" :class="hasWarning(task) ? 'warning' : 'error'">
    <component :is="hasWarning(task) ? TriangleAlert : CircleAlert" :size="17" aria-hidden="true" />
    <span>
      <strong>{{ t(task.warning.label) }}</strong>
      <template v-if="task.warning.reason"> · {{ t(task.warning.reason) }}</template>
    </span>
  </p>
</template>
