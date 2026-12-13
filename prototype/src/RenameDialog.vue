<script setup lang="ts">
import { ref } from 'vue'
import { describe, t } from './i18n'
import DialogShell from './DialogShell.vue'
import { useConnection } from './remote'
import { renamePath, validName } from './operations'
import type { Task } from './tasks'
const props = defineProps<{ task: Task; path: string }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const initial = props.path.split('/').at(-1)!
const name = ref(initial)
const error = ref('')
const { busy, write, blocked } = useConnection()
async function submit() {
  if (blocked.value || !validName(name.value) || initial === name.value) return
  error.value = ''
  try {
    await write((c) => renamePath(c, props.task, props.path, name.value))
    emit('saved')
  } catch (e) {
    error.value = describe(e)
  }
}
</script>
<template>
  <DialogShell :title="t('重命名')" :locked="busy" @close="emit('close')">
    <p class="muted path">{{ path }}</p>
    <form id="rename" @submit.prevent="submit">
      <label class="field">{{ t('新名称') }}<input v-model="name" required autocomplete="off" autofocus /></label>
    </form>
    <p class="notice">{{ t('这也会更改磁盘上的文件或目录名称。') }}</p>
    <p role="alert" v-if="!validName(name)" class="validation">{{ describe(new Error('name')) }}</p>
    <p role="alert" v-if="error" class="validation">{{ error }}</p>
    <template #footer>
      <button class="secondary" :disabled="busy" @click="emit('close')">{{ t('取消') }}</button>
      <button
        form="rename"
        type="submit"
        class="primary"
        :disabled="blocked || !validName(name) || initial === name"
      >
        {{ t('确认重命名') }}
      </button>
    </template>
  </DialogShell>
</template>
