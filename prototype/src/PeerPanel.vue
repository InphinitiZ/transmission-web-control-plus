<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, RefreshCw, Eye, EyeOff } from '@lucide/vue'
import { api } from './client'
import { t } from './i18n'
import { useResource } from './resource'
import { rateText } from './tasks'

type Peer = {
  address: string
  port: number
  clientName: string
  progress: number
  rateToClient: number
  rateToPeer: number
  isUTP: boolean
  isEncrypted: boolean
}
const props = defineProps<{ hash: string }>()
const { data, loading, error, reload } = useResource(async () => {
  const { peers } = await api().inspector.read<{ peers: Peer[] }>(props.hash, ['peers'])
  if (!Array.isArray(peers) || peers.some((p) => typeof p?.address !== 'string' || !Number.isFinite(p.progress)))
    throw Error('invalid')
  return peers
}, 5000)
const hidden = ref(false)
const page = ref(0)
const pages = computed(() => Math.ceil((data.value?.length || 0) / 40))
watch(pages, (n) => (page.value = Math.max(0, Math.min(page.value, n - 1))))
const rows = computed(() => data.value?.slice(page.value * 40, page.value * 40 + 40))
</script>
<template>
  <div class="detail-stack">
    <div class="line-controls">
      <h3>{{ t('已连接节点') }} · {{ data?.length ?? '—' }}</h3>
      <div class="spacer"></div>
      <button class="icon" :aria-label="hidden ? t('显示 IP') : t('隐藏 IP')" @click="hidden = !hidden">
        <EyeOff v-if="hidden" /><Eye v-else />
      </button>
      <button class="icon" :aria-label="t('刷新节点')" :disabled="loading" @click="reload">
        <RefreshCw :class="{ spinning: loading }" />
      </button>
    </div>
    <p role="alert" v-if="error" class="validation">{{ error }}</p>
    <p class="muted" v-else-if="!data">{{ t('正在读取…') }}</p>
    <p class="muted" v-else-if="!data.length">{{ t('当前没有连接的节点') }}</p>
    <article class="peer" v-for="(peer, i) of rows" :key="i">
      <div class="line-controls">
        <strong class="path" dir="ltr">{{ hidden ? '•••' : peer.address }}</strong>
        <div class="spacer"></div>
        <span>{{ Math.round(peer.progress * 100) }}%</span>
      </div>
      <div class="muted path">
        {{ peer.clientName || '—' }} · {{ peer.isUTP ? 'µTP' : 'TCP' }} {{ peer.isEncrypted ? t('加密') : '' }}
      </div>
      <div class="line-controls">
        <span class="down"><ArrowDown :size="14" />{{ rateText(peer.rateToClient / 1024 ** 2) }}</span
        ><span class="up"><ArrowUp :size="14" />{{ rateText(peer.rateToPeer / 1024 ** 2) }}</span>
      </div>
    </article>
    <div class="pager" v-if="pages > 1">
      <button class="icon" :aria-label="t('上一页')" :disabled="page === 0" @click="page--"><ChevronLeft /></button
      >{{ page + 1 }} / {{ pages
      }}<button class="icon" :aria-label="t('下一页')" :disabled="page + 1 >= pages" @click="page++">
        <ChevronRight />
      </button>
    </div>
  </div>
</template>
