<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, ChevronLeft, Folder, File, Pencil, Search } from '@lucide/vue'
import { t } from './i18n'
import { sizeText } from './tasks'
import type { FileEntry, FileChoice } from './metainfo'

const props = defineProps<{
  files: FileEntry[]
  progress?: number[]
  rename?: boolean
  renameBlocked?: boolean
  disabled?: boolean
}>()
const draft = defineModel<FileChoice[]>({ required: true })
const emit = defineEmits<{ rename: [path: string] }>()
type Node = { path: string; name: string; indexes: number[]; children?: Map<string, Node>; depth: number }
function folder(path: string, name: string, depth: number): Node {
  return { path, name, depth, indexes: [], children: new Map() }
}
const tree = computed(() => {
  const root = folder('', '', -1)
  props.files.forEach((file, i) => {
    const parts = file.name.split('/')
    let parent = root
    root.indexes.push(i)
    for (const [depth, name] of parts.entries()) {
      const path = parent.path ? parent.path + '/' + name : name
      if (depth === parts.length - 1) {
        parent.children!.set('#' + i, { name, path, indexes: [i], depth })
      } else {
        const key = '/' + name
        if (!parent.children!.has(key)) parent.children!.set(key, folder(path, name, depth))
        parent = parent.children!.get(key)!
        parent.indexes.push(i)
      }
    }
  })
  return root
})
const closed = ref(new Set<string>())
const search = ref('')
const page = ref(0)
const size = 60
const visible = computed(() => {
  const rows: Node[] = []
  const term = search.value.trim().toLowerCase()
  if (term) {
    props.files.forEach((file, i) => {
      if (file.name.toLowerCase().includes(term))
        rows.push({ path: file.name, name: file.name, depth: 0, indexes: [i] })
    })
    return rows
  }
  // Iterative traversal also handles deeply nested paths.
  const stack = Array.from(tree.value.children!.values()).reverse()
  while (stack.length) {
    const node = stack.pop()!
    rows.push(node)
    if (node.children && !closed.value.has(node.path)) {
      for (const child of Array.from(node.children.values()).reverse()) stack.push(child)
    }
  }
  return rows
})
const pages = computed(() => Math.ceil(visible.value.length / size))
watch(pages, (n) => (page.value = Math.max(0, Math.min(n - 1, page.value))))
watch(search, () => (page.value = 0))
const scope = computed(() => (search.value.trim() ? visible.value.flatMap((r) => r.indexes) : tree.value.indexes))
const count = computed(() => draft.value.filter((d) => d.wanted).length)
const total = computed(() =>
  props.files.reduce((sum, file, i) => sum + (draft.value[i]?.wanted ? file.length : 0), 0),
)
function checked(indexes: number[]) {
  return !!indexes.length && indexes.every((i) => draft.value[i].wanted)
}
function partial(indexes: number[]) {
  return !checked(indexes) && indexes.some((i) => draft.value[i].wanted)
}
function choose(indexes: number[], state: boolean) {
  for (const i of indexes) draft.value[i].wanted = state
}
function priority(ids: number[]) {
  const level = draft.value[ids[0]].priority
  return ids.every((i) => draft.value[i].priority === level) ? level : ''
}
function setPriority(ids: number[], event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  for (const i of ids) draft.value[i].priority = value
}
function toggle(path: string) {
  if (closed.value.has(path)) closed.value.delete(path)
  else closed.value.add(path)
}
const rows = computed(() =>
  visible.value.slice(page.value * size, (page.value + 1) * size).map((node) => {
    let length = 0,
      done = 0
    for (const index of node.indexes) {
      length += props.files[index].length
      done += props.progress?.[index] ?? props.files[index].done
    }
    return { ...node, length, progress: length ? Math.min(100, Math.floor((100 * done) / length)) : 0 }
  }),
)
</script>

<template>
  <div class="file-tree">
    <label class="tree-search"
      ><Search :size="15" /><input
        type="search"
        v-model="search"
        :placeholder="t('搜索文件或目录')"
        :aria-label="t('搜索文件或目录')"
    /></label>
    <div class="tree-summary">
      <input
        type="checkbox"
        :aria-label="t('全选列出的文件')"
        :disabled="disabled || !scope.length"
        :checked="checked(scope)"
        :indeterminate="partial(scope)"
        @change="choose(scope, !checked(scope))"
      />
      <span>{{ t('已选 {0} / {1}', count, files.length) }} · {{ sizeText(total / 1024 ** 2) }}</span>
      <div class="spacer"></div>
      <span>{{ t('优先级') }}</span>
    </div>
    <div
      v-for="row of rows"
      :key="row.path + '-' + row.indexes[0]"
      class="file-row"
      :class="{ branch: row.children }"
      :style="{ '--depth': Math.min(5, row.depth) }"
    >
      <input
        type="checkbox"
        :disabled="disabled"
        :aria-label="t('选择 {0}', row.path)"
        :checked="checked(row.indexes)"
        :indeterminate="partial(row.indexes)"
        @change="choose(row.indexes, !checked(row.indexes))"
      />
      <button
        v-if="row.children"
        type="button"
        class="branch-icon"
        :aria-expanded="!closed.has(row.path)"
        :aria-label="row.name"
        @click="toggle(row.path)"
      >
        <ChevronRight :class="{ expanded: !closed.has(row.path) }" :size="13" /><Folder :size="16" />
      </button>
      <File v-else :size="15" class="leaf-icon" />
      <div class="file-caption" :title="row.path">
        <span dir="auto">{{ row.name }}</span>
        <small
          >{{ sizeText(row.length / 1024 ** 2) }}<template v-if="rename"> · {{ row.progress }}%</template></small
        >
      </div>
      <button
        type="button"
        class="icon"
        v-if="rename"
        :disabled="disabled || renameBlocked"
        :aria-label="t('重命名 {0}', row.path)"
        @click="emit('rename', row.path)"
      >
        <Pencil :size="14" />
      </button>
      <select
        :disabled="disabled"
        :aria-label="t('{0} 的优先级', row.path)"
        :value="priority(row.indexes)"
        @change="setPriority(row.indexes, $event)"
      >
        <option value="" disabled>{{ t('混合') }}</option>
        <option value="1">{{ t('高') }}</option>
        <option value="0">{{ t('普通') }}</option>
        <option value="-1">{{ t('低') }}</option>
      </select>
    </div>
    <p v-if="!rows.length" class="muted">{{ t('没有匹配的文件') }}</p>
    <div v-if="pages > 1" class="pager">
      <button type="button" :disabled="page === 0" class="icon" :aria-label="t('文件上一页')" @click="page--">
        <ChevronLeft />
      </button>
      {{ page + 1 }} / {{ pages }}
      <button
        type="button"
        :disabled="page + 1 >= pages"
        class="icon"
        :aria-label="t('文件下一页')"
        @click="page++"
      >
        <ChevronRight />
      </button>
    </div>
    <small v-if="!count" class="validation">{{ t('请至少选择一个文件') }}</small>
  </div>
</template>
