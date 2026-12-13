<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { X } from '@lucide/vue'
import { t } from './i18n'

const props = defineProps<{ title: string; locked?: boolean; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const box = ref<HTMLDialogElement>()
onMounted(() => box.value?.showModal())
function close() {
  if (!props.locked) emit('close')
}
</script>
<template>
  <dialog
    ref="box"
    class="sheet"
    :class="{ wide }"
    :aria-label="title"
    @cancel.prevent="close"
    @click.self="close"
  >
    <div class="sheet-inner">
      <header>
        <h2>{{ title }}</h2>
        <button type="button" :disabled="locked" class="icon" :aria-label="t('关闭')" @click="close"><X /></button>
      </header>
      <div class="modal-content"><slot /></div>
      <footer v-if="$slots.footer"><slot name="footer" /></footer>
    </div>
  </dialog>
</template>
