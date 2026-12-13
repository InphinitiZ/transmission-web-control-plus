<script setup lang="ts">
import { Archive, Disc3, Music, Play, BookOpen } from '@lucide/vue'
import type { Kind } from './tasks'
defineProps<{ kind: Kind }>()
const glyphs = { audio: Music, video: Play, iso: Disc3, book: BookOpen, archive: Archive }
</script>

<template>
  <svg v-if="kind === 'folder'" class="file-icon" viewBox="0 0 24 26" aria-hidden="true">
    <path d="M1 6Q1 4 3 4H9L12 7H21Q23 7 23 9V20Q23 22 21 22H3Q1 22 1 20Z" fill="#e9a235" />
    <rect x="1" y="8" width="22" height="14" rx="2.5" fill="#ffbf49" />
    <path d="M3 8.5h18" stroke="#ffd47a" stroke-linecap="round" />
  </svg>
  <span v-else class="file-icon" :class="kind" aria-hidden="true">
    <svg viewBox="0 0 24 26">
      <path fill="currentColor" d="M5 1H14L21.5 8.5V22Q21.5 25 18.5 25H5Q2 25 2 22V4Q2 1 5 1Z" />
      <path fill="#fff" opacity=".45" d="M14 1V6Q14 8.5 16.5 8.5H21.5Z" />
    </svg>
    <component :is="glyphs[kind]" :size="12" :stroke-width="2.4" :fill="kind === 'video' ? 'white' : 'none'" />
  </span>
</template>
