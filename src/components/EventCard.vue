<script setup lang="ts">
import { computed, ref } from 'vue'
import { marked } from 'marked'
import {
  categorize,
  formatTime,
  summarize,
  type CopilotEvent,
  type AggregatedAssistantMessage,
} from '@/lib/copilotEvents'

const props = defineProps<{
  event: CopilotEvent
  aggregated?: AggregatedAssistantMessage
}>()

marked.setOptions({ breaks: true, gfm: true })

const open = ref(false)
const category = computed(() => categorize(props.event))
const time = computed(() => formatTime(props.event.timestamp))
const summary = computed(() => summarize(props.event))

// Narrowed views — each is either the typed event or null.
const assistantMessage = computed(() =>
  props.event.type === 'assistant.message' ? props.event : null,
)
const userMessage = computed(() =>
  props.event.type === 'user.message' ? props.event : null,
)
const resultEvent = computed(() =>
  props.event.type === 'result' ? props.event : null,
)
const toolStart = computed(() =>
  props.event.type === 'tool.execution_start' ? props.event : null,
)
const toolComplete = computed(() =>
  props.event.type === 'tool.execution_complete' ? props.event : null,
)

const bubbleText = computed(() => {
  if (assistantMessage.value) {
    return props.aggregated?.content ?? assistantMessage.value.data.content
  }
  if (userMessage.value) return userMessage.value.data.content
  return ''
})

const bubbleHtml = computed(() => marked.parse(bubbleText.value) as string)

const fullPayload = computed(() => JSON.stringify(props.event, null, 2))
</script>

<template>
  <article class="card" :data-cat="category" :class="{ ephemeral: event.ephemeral }">
    <header class="head" @click="open = !open">
      <span class="dot" />
      <span class="type">{{ event.type }}</span>
      <span v-if="event.ephemeral" class="tag-ephemeral">ephemeral</span>
      <span class="time">{{ time }}</span>
    </header>

    <div
      v-if="assistantMessage && bubbleText"
      class="bubble prose"
      v-html="bubbleHtml"
    />
    <div v-else-if="userMessage && bubbleText" class="bubble user">{{ bubbleText }}</div>

    <div v-else-if="toolStart" class="tool">
      <span class="tool-name">{{ toolStart.data.toolName }}</span>
      <code class="tool-args">{{ JSON.stringify(toolStart.data.arguments) }}</code>
    </div>

    <div v-else-if="toolComplete" class="tool">
      <span class="tool-name" :class="toolComplete.data.success ? 'ok' : 'bad'">
        {{ toolComplete.data.success ? '✓' : '✕' }}
      </span>
      <pre v-if="toolComplete.data.success && toolComplete.data.result?.content" class="tool-result">{{ toolComplete.data.result.content }}</pre>
      <span v-else-if="!toolComplete.data.success" class="tool-error">
        {{ toolComplete.data.error?.message }}
      </span>
    </div>

    <div v-else-if="resultEvent" class="result">
      <div class="stat" v-if="resultEvent.usage.premiumRequests != null">
        <span class="stat-label">requests</span>
        <span class="stat-value">{{ resultEvent.usage.premiumRequests }}</span>
      </div>
      <div class="stat" v-if="resultEvent.usage.totalApiDurationMs != null">
        <span class="stat-label">api</span>
        <span class="stat-value">{{ (resultEvent.usage.totalApiDurationMs / 1000).toFixed(2) }}s</span>
      </div>
      <div class="stat" v-if="resultEvent.usage.sessionDurationMs != null">
        <span class="stat-label">total</span>
        <span class="stat-value">{{ (resultEvent.usage.sessionDurationMs / 1000).toFixed(2) }}s</span>
      </div>
      <div class="stat">
        <span class="stat-label">exit</span>
        <span class="stat-value" :class="{ ok: resultEvent.exitCode === 0, bad: resultEvent.exitCode !== 0 }">
          {{ resultEvent.exitCode }}
        </span>
      </div>
    </div>

    <p v-else class="summary">{{ summary }}</p>

    <button v-if="!open" class="expand" @click="open = true">show payload</button>
    <pre v-else class="payload">{{ fullPayload }}</pre>
  </article>
</template>

<style scoped>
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

.card[data-cat='session'] {
  border-left-color: var(--gray);
}
.card[data-cat='user'] {
  border-left-color: var(--blue);
}
.card[data-cat='assistant'] {
  border-left-color: var(--purple);
}
.card[data-cat='tool'] {
  border-left-color: var(--orange);
}
.card[data-cat='result'] {
  border-left-color: var(--green);
}
.card[data-cat='other'] {
  border-left-color: var(--text-faint);
}

.card.ephemeral {
  opacity: 0.7;
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.card[data-cat='session'] .dot {
  color: var(--gray);
}
.card[data-cat='user'] .dot {
  color: var(--blue);
}
.card[data-cat='assistant'] .dot {
  color: var(--purple);
}
.card[data-cat='tool'] .dot {
  color: var(--orange);
}
.card[data-cat='result'] .dot {
  color: var(--green);
}

.type {
  color: var(--text);
  font-weight: 500;
}

.time {
  margin-left: auto;
  color: var(--text-faint);
  font-size: 11px;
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

.summary {
  margin: 0;
  color: var(--text-dim);
  font-size: 13px;
  word-break: break-word;
}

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
  max-width: 68ch;
  padding: 14px 18px;
}

.prose :deep(> *:first-child) {
  margin-top: 0;
}
.prose :deep(> *:last-child) {
  margin-bottom: 0;
}

.prose :deep(p) {
  margin: 0 0 0.9em;
}

.prose :deep(h1),
.prose :deep(h2),
.prose :deep(h3),
.prose :deep(h4) {
  margin: 1.4em 0 0.5em;
  line-height: 1.3;
  font-weight: 600;
  color: var(--text);
}
.prose :deep(h1) { font-size: 1.5em; }
.prose :deep(h2) { font-size: 1.25em; }
.prose :deep(h3) { font-size: 1.1em; }
.prose :deep(h4) { font-size: 1em; }

.prose :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.prose :deep(ul),
.prose :deep(ol) {
  margin: 0 0 0.9em;
  padding-left: 1.4em;
}
.prose :deep(li) {
  margin: 0.2em 0;
}
.prose :deep(li > p) {
  margin: 0.2em 0;
}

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

.prose :deep(pre code) {
  background: transparent;
  border: 0;
  padding: 0;
  font-size: 0.9em;
}

.prose :deep(table) {
  border-collapse: collapse;
  margin: 0 0 0.9em;
  font-size: 0.95em;
}
.prose :deep(th),
.prose :deep(td) {
  border: 1px solid var(--border);
  padding: 6px 10px;
  text-align: left;
}
.prose :deep(th) {
  background: var(--bg-soft);
  font-weight: 600;
}

.prose :deep(img) {
  max-width: 100%;
  border-radius: 6px;
}

.prose :deep(strong) { color: var(--text); font-weight: 600; }
.prose :deep(em) { color: var(--text-dim); }

.tool {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
}

.tool-name {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  color: var(--orange);
  font-weight: 500;
}

.tool-name.ok {
  color: var(--green);
}

.tool-name.bad {
  color: var(--red);
}

.tool-args {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 4px 8px;
  color: var(--text-dim);
  font-size: 11.5px;
  word-break: break-word;
  white-space: pre-wrap;
}

.tool-result {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 6px 8px;
  font-size: 11.5px;
  color: var(--text-dim);
  max-height: 200px;
  overflow: auto;
  margin: 0;
}

.tool-error {
  color: var(--red);
}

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

.stat-value.ok {
  color: var(--green);
}

.stat-value.bad {
  color: var(--red);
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
</style>
