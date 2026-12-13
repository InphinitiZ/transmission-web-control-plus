import { watch } from 'vue'
import translations from './messages.json'
import { preference } from './preferences'

export const languages = { 'zh-CN': '简体中文', en: 'English', 'zh-TW': '繁體中文' }
export type Locale = keyof typeof languages
const fallback = /^zh-(?:TW|HK|MO|Hant)/i.test(navigator.language)
  ? 'zh-TW'
  : /^zh/i.test(navigator.language)
    ? 'zh-CN'
    : 'en'
export const locale = preference<Locale>('language', fallback, (v) => Object.hasOwn(languages, v))
watch(
  locale,
  (value) => {
    document.documentElement.lang = value
  },
  { immediate: true },
)

const messages: Record<string, string[]> = translations
export function t(key: string, ...values: (number | string)[]) {
  const translated = locale.value === 'zh-CN' ? key : (messages[key]?.[locale.value === 'en' ? 0 : 1] ?? key)
  return translated.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)]))
}

// RPC error messages may include credentials, URLs or local filesystem paths.
// Only present our own descriptions, including for unexpected responses.
export function describe(error: unknown) {
  const code = error instanceof Error ? error.message : ''
  const message: Record<string, string> = {
    changed: '数据已变更，请重新载入后再操作',
    auth: '访问被拒绝，请检查登录状态',
    invalid: '数据格式无效，请检查输入或刷新',
    unsupported: '当前服务端不支持此功能',
    offline: '与服务端的连接中断，请核对操作结果',
    busy: '另一项操作正在进行',
    metadata: '正在等待种子元数据，请稍后刷新',
    unavailable: '暂时无法获取分片数据',
    expired: '预览已过期，请重新预览',
    invalidAddress: '请输入有效的 HTTP、HTTPS 或 UDP 地址',
    duplicate: '存在重复的 Tracker 地址',
    emptyTier: 'Tracker 分组不能为空',
    merge: '不同组中的站点可能被服务端合并，请检查分组',
    consent: '请核对并确认本次修改',
    publicTracker: '不能把公共默认 Tracker 添加到私有种子',
    unchanged: '没有需要保存的修改',
    badLimit: '启用限速时请填写正整数',
    unverified: '暂时无法确认是否生效，请刷新核对，避免重复提交',
    rejected: '服务端拒绝了操作，请检查参数和权限',
    file: '无法解析种子，请检查文件或链接',
    path: '请填写有效的服务端绝对路径',
    name: '名称不能为空，不能包含路径分隔符或控制字符',
    empty: '请至少选择一个文件',
  }
  return t(Object.hasOwn(message, code) ? message[code] : '操作失败，请刷新并核对结果')
}
