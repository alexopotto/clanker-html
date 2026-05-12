import { shallowRef } from 'vue'
import { createHighlighter, type Highlighter, type BundledLanguage } from 'shiki'

const THEME = 'github-dark-default'

const LANGS: BundledLanguage[] = [
  'json',
  'javascript',
  'typescript',
  'tsx',
  'jsx',
  'python',
  'bash',
  'shell',
  'html',
  'css',
  'vue',
  'markdown',
  'yaml',
  'diff',
  'sql',
  'go',
  'rust',
]

const KNOWN_LANGS = new Set<string>(LANGS)
const ALIASES: Record<string, BundledLanguage> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  '': 'text' as BundledLanguage,
  text: 'text' as BundledLanguage,
  plaintext: 'text' as BundledLanguage,
}

const highlighter = shallowRef<Highlighter | null>(null)
let initPromise: Promise<Highlighter> | null = null

export const shikiReady = highlighter

export function initShiki(): Promise<Highlighter> {
  if (initPromise) return initPromise
  initPromise = createHighlighter({ themes: [THEME], langs: LANGS }).then((hl) => {
    highlighter.value = hl
    return hl
  })
  return initPromise
}

function resolveLang(lang: string | undefined): string {
  const l = (lang ?? '').toLowerCase().trim()
  const aliased = ALIASES[l]
  if (aliased) return aliased
  if (KNOWN_LANGS.has(l)) return l
  return 'text'
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fallback(code: string): string {
  return `<pre class="shiki shiki-pending"><code>${escapeHtml(code)}</code></pre>`
}

export function highlightToHtml(code: string, lang?: string): string {
  const hl = highlighter.value
  if (!hl) return fallback(code)
  try {
    return hl.codeToHtml(code, {
      lang: resolveLang(lang),
      theme: THEME,
      transformers: [
        {
          pre(node) {
            const style = node.properties.style
            if (typeof style !== 'string') return
            const stripped = style.replace(/background-color:[^;]*;?/g, '').trim()
            if (stripped) {
              node.properties.style = stripped
            } else {
              delete node.properties.style
            }
          },
        },
      ],
    })
  } catch {
    return fallback(code)
  }
}
