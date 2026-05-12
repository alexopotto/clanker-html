<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate'
import EventCard from '@/components/EventCard.vue'
import {
  aggregateAssistantMessages,
  aggregateReasoningContent,
  categorize,
  computeSessionSummary,
  pairToolExecutions,
  parseCopilotStream,
  type CopilotEvent,
  type EventCategory,
} from '@/lib/copilotEvents'
import { sampleStream } from '@/lib/sampleStream'

function encodeHash(s: string): string {
  return btoa(strFromU8(zlibSync(strToU8(s), { level: 9 }), true))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function decodeHash(hash: string): string {
  const b64 = hash.replace(/-/g, '+').replace(/_/g, '/')
  return strFromU8(unzlibSync(strToU8(atob(b64), true)))
}

const initialHash = location.hash.slice(1)
let initialInput = ''
if (initialHash) {
  try {
    initialInput = decodeHash(initialHash)
  } catch (err) {
    console.error('Failed to decode shared URL', err)
  }
}

const input = ref(initialInput)
const shareStatus = ref<'' | 'copied' | 'too-large'>('')
let shareStatusTimer: ReturnType<typeof setTimeout> | null = null
let hashWriteTimer: ReturnType<typeof setTimeout> | null = null

// Browsers cap URLs around 2MB; keep a conservative ceiling for the encoded hash.
const MAX_HASH_LEN = 64 * 1024

watch(input, (val) => {
  if (hashWriteTimer) clearTimeout(hashWriteTimer)
  hashWriteTimer = setTimeout(() => {
    const next = val ? '#' + encodeHash(val) : ' '
    if (next.length > MAX_HASH_LEN + 1) {
      // Too big to round-trip via URL — drop the hash so we don't write a stale state.
      history.replaceState({}, '', location.pathname + location.search)
      return
    }
    history.replaceState({}, '', location.pathname + location.search + next)
  }, 300)
})

function flashStatus(s: 'copied' | 'too-large') {
  shareStatus.value = s
  if (shareStatusTimer) clearTimeout(shareStatusTimer)
  shareStatusTimer = setTimeout(() => (shareStatus.value = ''), 1800)
}

async function share() {
  if (!input.value) return
  const encoded = encodeHash(input.value)
  if (encoded.length > MAX_HASH_LEN) {
    flashStatus('too-large')
    return
  }
  const url = location.origin + location.pathname + location.search + '#' + encoded
  try {
    await navigator.clipboard.writeText(url)
    flashStatus('copied')
  } catch {
    history.replaceState({}, '', url)
    flashStatus('copied')
  }
}
const showEphemeral = ref(false)
const showParseErrors = ref(false)

const ALL_CATEGORIES: EventCategory[] = ['session', 'user', 'assistant', 'tool', 'result', 'other']
const activeCategories = ref(new Set<EventCategory>(ALL_CATEGORIES))

const parsed = computed(() => parseCopilotStream(input.value))
const aggregated = computed(() => aggregateAssistantMessages(parsed.value.events))
const reasoningMap = computed(() => aggregateReasoningContent(parsed.value.events))
const toolPairMap = computed(() => pairToolExecutions(parsed.value.events))
const summary = computed(() => computeSessionSummary(parsed.value.events))

const sessionStartMs = computed(() => {
  const ts = parsed.value.events[0]?.timestamp
  return ts ? new Date(ts).getTime() : 0
})

function getRelativeMs(ev: CopilotEvent): number {
  const ts = ev.timestamp
  if (!ts) return 0
  return new Date(ts).getTime() - sessionStartMs.value
}

function getAggregatedMessage(ev: CopilotEvent) {
  if (
    ev.type === 'assistant.message' ||
    ev.type === 'assistant.message_delta' ||
    ev.type === 'assistant.message_start'
  ) {
    const d = ev.data as { messageId?: string }
    return aggregated.value.get(d.messageId ?? '')
  }
  return undefined
}

function getAggregatedReasoning(ev: CopilotEvent) {
  if (ev.type === 'assistant.reasoning') {
    return reasoningMap.value.get(ev.data.reasoningId)
  }
  return undefined
}

function getToolPair(ev: CopilotEvent) {
  if (ev.type === 'tool.execution_complete' || ev.type === 'tool.execution_start') {
    return toolPairMap.value.get(ev.data.toolCallId)
  }
  return undefined
}

function evKey(ev: CopilotEvent, idx: number): string | number {
  return (ev as { id?: string }).id ?? idx
}

const categoryCounts = computed(() => {
  const counts = Object.fromEntries(ALL_CATEGORIES.map((c) => [c, 0])) as Record<EventCategory, number>
  for (const ev of parsed.value.events) {
    if (!showEphemeral.value && (ev.ephemeral || ev.type === 'assistant.reasoning_delta')) continue
    counts[categorize(ev)]++
  }
  return counts
})

function toggleCategory(cat: EventCategory) {
  const next = new Set(activeCategories.value)
  if (next.has(cat)) {
    if (next.size > 1) next.delete(cat)
  } else {
    next.add(cat)
  }
  activeCategories.value = next
}

const isAllActive = computed(() => ALL_CATEGORIES.every((c) => activeCategories.value.has(c)))

function resetCategories() {
  activeCategories.value = new Set(ALL_CATEGORIES)
}

const visibleEvents = computed(() =>
  parsed.value.events.filter((ev) => {
    if (!showEphemeral.value && (ev.ephemeral || ev.type === 'assistant.reasoning_delta')) return false
    if (!activeCategories.value.has(categorize(ev))) return false
    // Hide start events that have a matching complete — they render merged inside the complete card
    if (ev.type === 'tool.execution_start' && toolPairMap.value.get(ev.data.toolCallId)?.complete) {
      return false
    }
    return true
  }),
)

const counts = computed(() => {
  const total = parsed.value.events.length
  const ephemeral = parsed.value.events.filter(
    (e) => e.ephemeral || e.type === 'assistant.reasoning_delta',
  ).length
  return { total, ephemeral, shown: visibleEvents.value.length }
})

function fmtDur(ms: number): string {
  return (ms / 1000).toFixed(2) + 's'
}

function clear() {
  input.value = ''
}
function loadSample() {
  input.value = sampleStream
}
</script>

<template>
  <section class="page">
    <!-- ── LEFT PANE ───────────────────────────── -->
    <div class="pane left">
      <div class="pane-head">
        <h2>Paste Copilot JSON stream</h2>
        <div class="actions">
          <button @click="loadSample">sample</button>
          <button @click="share" :disabled="!input" :title="shareStatus === 'too-large' ? 'payload too large to share via URL' : 'copy share URL'">
            {{ shareStatus === 'copied' ? 'copied!' : shareStatus === 'too-large' ? 'too large' : 'share' }}
          </button>
          <button @click="clear" :disabled="!input">clear</button>
        </div>
      </div>
      <textarea
        v-model="input"
        spellcheck="false"
        placeholder="copilot -p &quot;hello&quot; --output-format json --stream on"
      />
      <p class="hint">One JSON event per line. Shell prompts and blank lines are ignored.</p>
    </div>

    <!-- ── RIGHT PANE ──────────────────────────── -->
    <div class="pane right">
      <div class="pane-head">
        <h2>Timeline</h2>
        <label class="toggle">
          <input type="checkbox" v-model="showEphemeral" />
          show ephemeral ({{ counts.ephemeral }})
        </label>
      </div>

      <!-- Session summary bar -->
      <div v-if="parsed.events.length" class="summary-bar">
        <span v-if="summary.turns" class="stat-pill">
          <span class="sp-label">turns</span>{{ summary.turns }}
        </span>
        <span v-if="summary.toolCalls" class="stat-pill">
          <span class="sp-label">tools</span>{{ summary.toolCalls }}
        </span>
        <span v-if="summary.model" class="stat-pill model-pill">{{ summary.model }}</span>
        <span v-if="summary.apiDurationMs != null" class="stat-pill">
          <span class="sp-label">api</span>{{ fmtDur(summary.apiDurationMs) }}
        </span>
        <span v-if="summary.sessionDurationMs != null" class="stat-pill">
          <span class="sp-label">total</span>{{ fmtDur(summary.sessionDurationMs) }}
        </span>
        <span
          v-if="summary.linesAdded != null || summary.linesRemoved != null"
          class="stat-pill changes-pill"
        >
          <span class="diff-added">+{{ summary.linesAdded ?? 0 }}</span>
          <span class="diff-removed">-{{ summary.linesRemoved ?? 0 }}</span>
        </span>
        <span
          v-if="summary.exitCode != null"
          class="stat-pill"
          :class="summary.exitCode === 0 ? 'exit-ok' : 'exit-bad'"
        >
          <span class="sp-label">exit</span>{{ summary.exitCode }}
        </span>
      </div>

      <!-- Category filter chips -->
      <div v-if="parsed.events.length" class="cat-filter">
        <button
          v-for="cat in ALL_CATEGORIES"
          :key="cat"
          class="cat-chip"
          :class="['cat-' + cat, { inactive: !activeCategories.has(cat) }]"
          :title="`toggle ${cat} events (${categoryCounts[cat]})`"
          @click="toggleCategory(cat)"
        >
          {{ cat }}<span class="chip-count">{{ categoryCounts[cat] }}</span>
        </button>
        <button v-if="!isAllActive" class="cat-chip reset-chip" @click="resetCategories">
          reset
        </button>
      </div>

      <!-- Parse errors (expandable) -->
      <div v-if="parsed.parseErrors.length" class="errors">
        <div class="errors-head" @click="showParseErrors = !showParseErrors">
          <span>⚠ {{ parsed.parseErrors.length }} line{{ parsed.parseErrors.length === 1 ? '' : 's' }} failed to parse</span>
          <span class="errors-caret">{{ showParseErrors ? '▲' : '▼' }}</span>
        </div>
        <ul v-if="showParseErrors" class="errors-list">
          <li v-for="e in parsed.parseErrors" :key="e.line" class="error-item">
            <span class="error-line">line {{ e.line }}</span>
            <code class="error-raw">{{ e.raw }}</code>
            <span class="error-msg">{{ e.error }}</span>
          </li>
        </ul>
      </div>

      <!-- Empty state -->
      <div v-if="visibleEvents.length === 0" class="empty">
        <template v-if="counts.total === 0">
          Paste output from <code>copilot --output-format json --stream on</code> on the left.
        </template>
        <template v-else>
          {{ counts.total }} event{{ counts.total === 1 ? '' : 's' }} parsed — all hidden. Toggle filters above.
        </template>
      </div>

      <!-- Timeline -->
      <div v-else class="timeline">
        <EventCard
          v-for="(ev, idx) in visibleEvents"
          :key="evKey(ev, idx)"
          :event="ev"
          :index="idx + 1"
          :relative-ms="getRelativeMs(ev)"
          :aggregated="getAggregatedMessage(ev)"
          :aggregated-reasoning="getAggregatedReasoning(ev)"
          :tool-pair="getToolPair(ev)"
        />
      </div>

      <footer class="meta">
        {{ counts.shown }} shown · {{ counts.total }} total
        <span v-if="parsed.skippedLines"> · {{ parsed.skippedLines }} skipped</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.page {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  min-height: 0;
  border-top: 1px solid transparent;
}

.pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 16px;
  gap: 10px;
}

.pane.left {
  border-right: 1px solid var(--border);
  background: var(--bg-raised);
}

.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pane-head h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-dim);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.actions {
  display: flex;
  gap: 6px;
}

.actions button {
  font-size: 11px;
  padding: 4px 10px;
}

.left textarea {
  flex: 1;
  min-height: 0;
  font-size: 12px;
  line-height: 1.5;
}

.hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 11px;
}

.toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-dim);
  cursor: pointer;
  user-select: none;
}

.toggle input {
  margin: 0;
  accent-color: var(--accent);
}

/* ── Summary bar ─────────────────────────────── */

.summary-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.stat-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: var(--bg-soft);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 12px;
  font-family: ui-monospace, monospace;
  color: var(--text-dim);
}

.sp-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-faint);
}

.model-pill {
  color: var(--purple);
  border-color: rgba(192, 132, 252, 0.35);
}

.changes-pill {
  gap: 6px;
}

.diff-added { color: var(--green); }
.diff-removed { color: var(--red); }
.exit-ok { color: var(--green); }
.exit-bad { color: var(--red); }

/* ── Category filter chips ───────────────────── */

.cat-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.cat-chip {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 12px;
  line-height: 1.4;
  transition: opacity 0.12s;
}

.cat-chip.inactive {
  opacity: 0.3;
}

.cat-chip.cat-session { border-color: var(--gray); }
.cat-chip.cat-user    { border-color: var(--blue); }
.cat-chip.cat-assistant { border-color: var(--purple); }
.cat-chip.cat-tool    { border-color: var(--orange); }
.cat-chip.cat-result  { border-color: var(--green); }
.cat-chip.cat-other   { border-color: var(--text-faint); }

.cat-chip:not(.inactive).cat-session  { color: var(--gray); }
.cat-chip:not(.inactive).cat-user     { color: var(--blue); }
.cat-chip:not(.inactive).cat-assistant { color: var(--purple); }
.cat-chip:not(.inactive).cat-tool     { color: var(--orange); }
.cat-chip:not(.inactive).cat-result   { color: var(--green); }

.reset-chip {
  border-color: var(--accent);
  color: var(--accent);
}

.chip-count {
  font-variant-numeric: tabular-nums;
  opacity: 0.65;
  margin-left: 3px;
}

/* ── Parse errors ────────────────────────────── */

.errors {
  background: rgba(248, 113, 113, 0.07);
  border: 1px solid rgba(248, 113, 113, 0.3);
  border-radius: 6px;
  overflow: hidden;
}

.errors-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  color: var(--red);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.errors-head:hover {
  background: rgba(248, 113, 113, 0.07);
}

.errors-caret {
  font-size: 10px;
  opacity: 0.7;
}

.errors-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid rgba(248, 113, 113, 0.2);
  max-height: 260px;
  overflow: auto;
}

.error-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(248, 113, 113, 0.1);
  font-size: 11.5px;
}

.error-item:last-child {
  border-bottom: none;
}

.error-line {
  font-family: ui-monospace, monospace;
  color: var(--red);
  font-size: 11px;
  font-weight: 600;
}

.error-raw {
  color: var(--text-dim);
  font-size: 11px;
  word-break: break-all;
  white-space: pre-wrap;
}

.error-msg {
  color: var(--text-faint);
  font-size: 11px;
}

/* ── Timeline ────────────────────────────────── */

.timeline {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}

.empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--text-faint);
  font-size: 13px;
  padding: 24px;
}

.empty code {
  background: var(--bg-soft);
  padding: 2px 6px;
  border-radius: 4px;
}

.meta {
  border-top: 1px solid var(--border);
  padding-top: 8px;
  font-size: 11px;
  color: var(--text-faint);
  font-family: ui-monospace, monospace;
}

@media (max-width: 800px) {
  .page {
    grid-template-columns: 1fr;
  }
  .pane.left {
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
  .left textarea {
    min-height: 200px;
  }
}
</style>
