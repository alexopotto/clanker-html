<script setup lang="ts">
import { computed, ref } from 'vue'
import { marked } from 'marked'
import {
  categorize,
  formatTime,
  summarize,
  type AggregatedAssistantMessage,
  type AggregatedReasoning,
  type CopilotEvent,
  type ToolExecutionCompleteEvent,
  type ToolExecutionStartEvent,
} from '@/lib/copilotEvents'
import { highlightToHtml, shikiReady } from '@/lib/shiki'

const props = defineProps<{
  event: CopilotEvent
  index?: number
  relativeMs?: number
  aggregated?: AggregatedAssistantMessage
  aggregatedReasoning?: AggregatedReasoning
  toolPair?: { start?: ToolExecutionStartEvent; complete?: ToolExecutionCompleteEvent }
}>()

marked.setOptions({ breaks: true, gfm: true })
marked.use({
  renderer: {
    code({ text, lang }) {
      return highlightToHtml(text, lang)
    },
  },
})

const open = ref(false)
const reasoningOpen = ref(false)
const copiedKey = ref<string | null>(null)

const category = computed(() => categorize(props.event))
const absTime = computed(() => formatTime(props.event.timestamp))
const relTime = computed(() => {
  const ms = props.relativeMs ?? 0
  if (ms < 1000) return `+${ms}ms`
  return `+${(ms / 1000).toFixed(2)}s`
})

// ── Narrow event-type views ────────────────────────
const assistantMessage = computed(() =>
  props.event.type === 'assistant.message' ? props.event : null,
)
const userMessage = computed(() =>
  props.event.type === 'user.message' ? props.event : null,
)
const resultEvent = computed(() =>
  props.event.type === 'result' ? props.event : null,
)
const toolStartEvent = computed(() =>
  props.event.type === 'tool.execution_start' ? props.event : null,
)
const toolCompleteEvent = computed(() =>
  props.event.type === 'tool.execution_complete' ? props.event : null,
)
const reasoningEvent = computed(() =>
  props.event.type === 'assistant.reasoning' ? props.event : null,
)

// Which body section to render (avoids broken v-else-if chains across sibling groups)
type BodyKind =
  | 'assistant'
  | 'user'
  | 'reasoning'
  | 'tool' // start-only or merged start+complete
  | 'tool-complete-only' // complete without a start pair
  | 'result'
  | 'summary'

const bodyKind = computed((): BodyKind => {
  if (assistantMessage.value) return 'assistant'
  if (userMessage.value?.data.content) return 'user'
  if (reasoningEvent.value) return 'reasoning'
  if (toolStartEvent.value || (toolCompleteEvent.value && props.toolPair?.start)) return 'tool'
  if (toolCompleteEvent.value) return 'tool-complete-only'
  if (resultEvent.value) return 'result'
  return 'summary'
})

// ── Assistant message ──────────────────────────────
const bubbleText = computed(() =>
  props.aggregated?.content ?? assistantMessage.value?.data.content ?? '',
)
const bubbleHtml = computed(() => {
  // depend on shiki readiness so code blocks re-render once it loads
  void shikiReady.value
  return marked.parse(bubbleText.value) as string
})
const assistantMeta = computed(() => ({
  model: props.aggregated?.model ?? assistantMessage.value?.data.model,
  tokens: props.aggregated?.outputTokens ?? assistantMessage.value?.data.outputTokens,
}))

// ── Reasoning ─────────────────────────────────────
const reasoningContent = computed(
  () => props.aggregatedReasoning?.content ?? reasoningEvent.value?.data.content ?? '',
)
const reasoningPreview = computed(() => {
  const c = reasoningContent.value
  if (!c) return '(no content)'
  return c.length > 90 ? c.slice(0, 90) + '…' : c
})

// ── Tool ──────────────────────────────────────────
const toolName = computed(
  () =>
    toolStartEvent.value?.data.toolName ??
    props.toolPair?.start?.data.toolName ??
    'tool',
)
const toolArgs = computed(
  () => toolStartEvent.value?.data.arguments ?? props.toolPair?.start?.data.arguments,
)
const toolArgsIsString = computed(() => typeof toolArgs.value === 'string')
const toolArgsJson = computed(() => {
  const args = toolArgs.value
  if (!args) return ''
  return typeof args === 'string' ? args : JSON.stringify(args, null, 2)
})
const toolArgsHtml = computed(() => {
  void shikiReady.value
  if (!toolArgsJson.value) return ''
  return highlightToHtml(toolArgsJson.value, toolArgsIsString.value ? 'text' : 'json')
})

const toolResult = computed(() => {
  const raw = toolCompleteEvent.value?.data.result?.content
  if (!raw) return { content: '', lang: 'text' }
  const trimmed = raw.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { content: JSON.stringify(JSON.parse(trimmed), null, 2), lang: 'json' }
    } catch {
      /* fall through */
    }
  }
  return { content: raw, lang: 'text' }
})
const toolResultHtml = computed(() => {
  void shikiReady.value
  if (!toolResult.value.content) return ''
  return highlightToHtml(toolResult.value.content, toolResult.value.lang)
})

const toolDurationMs = computed(() => {
  const startTs = props.toolPair?.start?.timestamp
  const endTs = props.event.timestamp
  if (!startTs || !endTs) return null
  return new Date(endTs).getTime() - new Date(startTs).getTime()
})

function fmtDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(2)}s`
}

// ── Copy ──────────────────────────────────────────
async function copy(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    setTimeout(() => {
      copiedKey.value = null
    }, 1500)
  } catch {
    // clipboard unavailable (e.g. non-https)
  }
}

const fullPayload = computed(() => JSON.stringify(props.event, null, 2))
const fullPayloadHtml = computed(() => {
  void shikiReady.value
  return highlightToHtml(fullPayload.value, 'json')
})
</script>

<template>
  <article class="card" :data-cat="category" :class="{ ephemeral: event.ephemeral }">

    <!-- ── Header ───────────────────────────────── -->
    <header class="head" @click="open = !open">
      <span v-if="index != null" class="seq">#{{ index }}</span>
      <span class="dot" />
      <span class="type">{{ event.type }}</span>
      <span v-if="event.ephemeral" class="tag-ephemeral">ephemeral</span>
      <span class="time" :title="absTime">{{ relTime }}</span>
    </header>

    <!-- ── Body: assistant message ──────────────── -->
    <template v-if="bodyKind === 'assistant'">
      <div v-if="bubbleText" class="bubble prose" v-html="bubbleHtml" />
      <div
        v-if="assistantMeta.model || assistantMeta.tokens != null"
        class="assistant-meta"
      >
        <span v-if="assistantMeta.model" class="meta-model">{{ assistantMeta.model }}</span>
        <span v-if="assistantMeta.tokens != null" class="meta-tokens">{{ assistantMeta.tokens }} tok</span>
      </div>
    </template>

    <!-- ── Body: user message ───────────────────── -->
    <div v-else-if="bodyKind === 'user'" class="bubble user">{{ userMessage!.data.content }}</div>

    <!-- ── Body: reasoning ──────────────────────── -->
    <div v-else-if="bodyKind === 'reasoning'" class="reasoning">
      <div class="reasoning-head" @click.stop="reasoningOpen = !reasoningOpen">
        <span class="reasoning-icon">🧠</span>
        <span class="reasoning-label">Thinking</span>
        <span class="reasoning-chars">{{ reasoningContent.length.toLocaleString() }} chars</span>
        <span class="reasoning-caret">{{ reasoningOpen ? '▲' : '▼' }}</span>
      </div>
      <p v-if="!reasoningOpen" class="reasoning-preview">{{ reasoningPreview }}</p>
      <div v-else class="reasoning-body-wrap">
        <pre class="reasoning-body">{{ reasoningContent }}</pre>
        <button class="copy-btn" @click.stop="copy('reasoning', reasoningContent)">
          {{ copiedKey === 'reasoning' ? '✓' : 'copy' }}
        </button>
      </div>
    </div>

    <!-- ── Body: tool (start or merged start+complete) ── -->
    <div v-else-if="bodyKind === 'tool'" class="tool">
      <div class="tool-header">
        <span class="tool-name">{{ toolName }}</span>
        <span v-if="toolDurationMs != null" class="tool-duration">{{ fmtDuration(toolDurationMs) }}</span>
        <span
          v-if="toolCompleteEvent"
          class="tool-status"
          :class="toolCompleteEvent.data.success ? 'ok' : 'bad'"
        >{{ toolCompleteEvent.data.success ? '✓' : '✕' }}</span>
      </div>

      <div v-if="toolArgsJson" class="tool-block-wrap">
        <div class="tool-args code-block" v-html="toolArgsHtml" />
        <button class="copy-btn" @click.stop="copy('args', toolArgsJson)">
          {{ copiedKey === 'args' ? '✓' : 'copy' }}
        </button>
      </div>

      <template v-if="toolCompleteEvent">
        <div
          v-if="toolCompleteEvent.data.success && toolCompleteEvent.data.result?.content"
          class="tool-block-wrap"
        >
          <div class="tool-result code-block" v-html="toolResultHtml" />
          <button class="copy-btn" @click.stop="copy('result', toolCompleteEvent.data.result.content)">
            {{ copiedKey === 'result' ? '✓' : 'copy' }}
          </button>
        </div>
        <span v-else-if="!toolCompleteEvent.data.success" class="tool-error">
          {{ toolCompleteEvent.data.error?.message }}
        </span>
      </template>
    </div>

    <!-- ── Body: tool complete only (no start pair) ─── -->
    <div v-else-if="bodyKind === 'tool-complete-only'" class="tool">
      <div class="tool-header">
        <span class="tool-status" :class="toolCompleteEvent!.data.success ? 'ok' : 'bad'">
          {{ toolCompleteEvent!.data.success ? '✓' : '✕' }}
        </span>
      </div>
      <div
        v-if="toolCompleteEvent!.data.success && toolCompleteEvent!.data.result?.content"
        class="tool-block-wrap"
      >
        <div class="tool-result code-block" v-html="toolResultHtml" />
        <button class="copy-btn" @click.stop="copy('result', toolCompleteEvent!.data.result.content)">
          {{ copiedKey === 'result' ? '✓' : 'copy' }}
        </button>
      </div>
      <span v-else-if="!toolCompleteEvent!.data.success" class="tool-error">
        {{ toolCompleteEvent!.data.error?.message }}
      </span>
    </div>

    <!-- ── Body: result stats ────────────────────── -->
    <div v-else-if="bodyKind === 'result'" class="result">
      <div class="stat" v-if="resultEvent!.usage.premiumRequests != null">
        <span class="stat-label">requests</span>
        <span class="stat-value">{{ resultEvent!.usage.premiumRequests }}</span>
      </div>
      <div class="stat" v-if="resultEvent!.usage.totalApiDurationMs != null">
        <span class="stat-label">api</span>
        <span class="stat-value">{{ (resultEvent!.usage.totalApiDurationMs / 1000).toFixed(2) }}s</span>
      </div>
      <div class="stat" v-if="resultEvent!.usage.sessionDurationMs != null">
        <span class="stat-label">total</span>
        <span class="stat-value">{{ (resultEvent!.usage.sessionDurationMs / 1000).toFixed(2) }}s</span>
      </div>
      <div class="stat">
        <span class="stat-label">exit</span>
        <span
          class="stat-value"
          :class="{ ok: resultEvent!.exitCode === 0, bad: resultEvent!.exitCode !== 0 }"
        >{{ resultEvent!.exitCode }}</span>
      </div>
    </div>

    <!-- ── Body: fallback summary ────────────────── -->
    <p v-else class="summary">{{ summarize(event) }}</p>

    <!-- ── Payload ───────────────────────────────── -->
    <div class="payload-row">
      <button class="expand" @click.stop="open = !open">
        {{ open ? 'hide payload' : 'show payload' }}
      </button>
      <button v-if="open" class="copy-btn" @click.stop="copy('payload', fullPayload)">
        {{ copiedKey === 'payload' ? '✓ copied' : 'copy' }}
      </button>
    </div>
    <div v-if="open" class="payload code-block" v-html="fullPayloadHtml" />

  </article>
</template>

<style scoped>
/* ── Card shell ──────────────────────────────── */

.card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-left-width: 3px;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card[data-cat='session']   { border-left-color: var(--gray); }
.card[data-cat='user']      { border-left-color: var(--blue); }
.card[data-cat='assistant'] { border-left-color: var(--purple); }
.card[data-cat='tool']      { border-left-color: var(--orange); }
.card[data-cat='result']    { border-left-color: var(--green); }
.card[data-cat='other']     { border-left-color: var(--text-faint); }

.card.ephemeral { opacity: 0.65; }

/* ── Header ──────────────────────────────────── */

.head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.seq {
  font-size: 10px;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.card[data-cat='session']   .dot { color: var(--gray); }
.card[data-cat='user']      .dot { color: var(--blue); }
.card[data-cat='assistant'] .dot { color: var(--purple); }
.card[data-cat='tool']      .dot { color: var(--orange); }
.card[data-cat='result']    .dot { color: var(--green); }

.type {
  color: var(--text);
  font-weight: 500;
}

.time {
  margin-left: auto;
  color: var(--text-faint);
  font-size: 11px;
  flex-shrink: 0;
}

.tag-ephemeral {
  font-size: 10px;
  color: var(--text-faint);
  border: 1px solid var(--border);
  padding: 1px 5px;
  border-radius: 3px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

/* ── Assistant message ───────────────────────── */

.bubble {
  background: var(--bg-soft);
  border-radius: 6px;
  padding: 10px 14px;
  word-break: break-word;
  font-size: 13px;
}

.bubble.user {
  white-space: pre-wrap;
}

.prose {
  font-family: ui-sans-serif, -apple-system, 'Segoe UI', sans-serif;
  font-size: 14px;
  line-height: 1.7;
  color: var(--text);
  padding: 14px 18px;
}

.prose :deep(> *:first-child) { margin-top: 0; }
.prose :deep(> *:last-child)  { margin-bottom: 0; }
.prose :deep(p)  { margin: 0 0 0.9em; }
.prose :deep(h1) { font-size: 1.5em; }
.prose :deep(h2) { font-size: 1.25em; }
.prose :deep(h3) { font-size: 1.1em; }
.prose :deep(h4) { font-size: 1em; }
.prose :deep(h1),
.prose :deep(h2),
.prose :deep(h3),
.prose :deep(h4) {
  margin: 1.4em 0 0.5em;
  line-height: 1.3;
  font-weight: 600;
  color: var(--text);
}
.prose :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.prose :deep(ul),
.prose :deep(ol)  { margin: 0 0 0.9em; padding-left: 1.4em; }
.prose :deep(li)  { margin: 0.2em 0; }
.prose :deep(li > p) { margin: 0.2em 0; }
.prose :deep(blockquote) {
  margin: 0 0 0.9em;
  padding: 0.3em 0.9em;
  border-left: 3px solid var(--border);
  color: var(--text-dim);
  font-style: italic;
}
.prose :deep(hr) {
  border: 0;
  border-top: 1px solid var(--border);
  margin: 1.4em 0;
}
.prose :deep(code) {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.88em;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
}
.prose :deep(pre) {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 10px 12px;
  margin: 0 0 0.9em;
  overflow: auto;
  line-height: 1.5;
}
.prose :deep(pre code) { background: transparent; border: 0; padding: 0; font-size: 0.9em; }
.prose :deep(table) { border-collapse: collapse; margin: 0 0 0.9em; font-size: 0.95em; }
.prose :deep(th),
.prose :deep(td) { border: 1px solid var(--border); padding: 6px 10px; text-align: left; }
.prose :deep(th) { background: var(--bg-soft); font-weight: 600; }
.prose :deep(img) { max-width: 100%; border-radius: 6px; }
.prose :deep(strong) { color: var(--text); font-weight: 600; }
.prose :deep(em) { color: var(--text-dim); }

.assistant-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 2px;
}

.meta-model {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--purple);
  opacity: 0.8;
}

.meta-tokens {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--text-faint);
}

/* ── Reasoning ───────────────────────────────── */

.reasoning {
  border: 1px solid var(--border);
  border-radius: 6px;
  overflow: hidden;
  background: var(--bg-soft);
}

.reasoning-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  cursor: pointer;
  user-select: none;
  font-size: 12px;
}

.reasoning-head:hover {
  background: rgba(255, 255, 255, 0.03);
}

.reasoning-icon {
  font-size: 13px;
  line-height: 1;
}

.reasoning-label {
  font-weight: 500;
  color: var(--text-dim);
}

.reasoning-chars {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--text-faint);
}

.reasoning-caret {
  margin-left: auto;
  font-size: 10px;
  color: var(--text-faint);
}

.reasoning-preview {
  margin: 0;
  padding: 0 10px 8px;
  font-size: 12px;
  color: var(--text-faint);
  font-style: italic;
  white-space: pre-wrap;
  word-break: break-word;
}

.reasoning-body-wrap {
  position: relative;
  border-top: 1px solid var(--border);
}

.reasoning-body {
  padding: 10px 12px;
  font-size: 12px;
  color: var(--text-dim);
  max-height: 400px;
  overflow: auto;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.reasoning-body-wrap .copy-btn {
  position: absolute;
  top: 6px;
  right: 8px;
}

/* ── Tool ────────────────────────────────────── */

.tool {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
}

.tool-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tool-name {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  color: var(--orange);
  font-weight: 600;
}

.tool-duration {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  color: var(--text-faint);
  background: var(--bg-soft);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 1px 5px;
}

.tool-status {
  font-family: ui-monospace, monospace;
  font-size: 13px;
}

.tool-status.ok  { color: var(--green); }
.tool-status.bad { color: var(--red); }

.tool-block-wrap {
  position: relative;
}

.tool-args,
.tool-result {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 6px 8px;
  padding-right: 44px; /* room for copy btn */
  color: var(--text-dim);
  font-size: 11.5px;
  max-height: 220px;
  overflow: auto;
  line-height: 1.5;
}

.tool-block-wrap .copy-btn {
  position: absolute;
  top: 5px;
  right: 6px;
}

.tool-error {
  color: var(--red);
  font-size: 12px;
}

/* ── Result stats ────────────────────────────── */

.result {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stat-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-faint);
}

.stat-value {
  font-family: ui-monospace, monospace;
  font-size: 14px;
  color: var(--text);
}

.stat-value.ok  { color: var(--green); }
.stat-value.bad { color: var(--red); }

/* ── Fallback summary ────────────────────────── */

.summary {
  margin: 0;
  color: var(--text-dim);
  font-size: 13px;
  word-break: break-word;
}

/* ── Payload ─────────────────────────────────── */

.payload-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.expand {
  align-self: flex-start;
  background: transparent;
  border: none;
  padding: 0;
  font-size: 11px;
  color: var(--text-faint);
  cursor: pointer;
}

.expand:hover {
  color: var(--accent);
  background: transparent;
  border: none;
  text-decoration: underline;
}

.copy-btn {
  font-size: 10px;
  padding: 2px 7px;
  color: var(--text-faint);
  background: var(--bg-soft);
  border: 1px solid var(--border);
  border-radius: 3px;
  cursor: pointer;
  transition: color 0.1s, border-color 0.1s;
  flex-shrink: 0;
}

.copy-btn:hover {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--bg-soft);
}

.payload {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 11.5px;
  color: var(--text-dim);
  max-height: 300px;
  overflow: auto;
}

/* ── Shiki output (used inside code-block containers + prose) ── */

.code-block :deep(pre.shiki) {
  margin: 0;
  padding: 0;
  background: transparent;
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: inherit;
  line-height: inherit;
}

.code-block :deep(pre.shiki code) {
  background: transparent;
  border: 0;
  padding: 0;
  display: block;
  white-space: pre;
}

.prose :deep(pre.shiki) {
  background: transparent;
}

.prose :deep(pre.shiki code) {
  background: transparent;
  border: 0;
  padding: 0;
}
</style>
