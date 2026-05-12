<script setup lang="ts">
import { computed, ref } from 'vue'
import EventCard from '@/components/EventCard.vue'
import { aggregateAssistantMessages, parseCopilotStream } from '@/lib/copilotEvents'
import { sampleStream } from '@/lib/sampleStream'

const input = ref(sampleStream)
const showEphemeral = ref(false)

const parsed = computed(() => parseCopilotStream(input.value))
const aggregated = computed(() => aggregateAssistantMessages(parsed.value.events))

const visibleEvents = computed(() => {
  const events = parsed.value.events
  // When deltas are merged into the final assistant.message, the partial
  // deltas become noise — hide them unless the user wants the raw firehose.
  return events.filter((ev) => {
    if (showEphemeral.value) return true
    if (ev.ephemeral) return false
    return true
  })
})

const counts = computed(() => {
  const total = parsed.value.events.length
  const ephemeral = parsed.value.events.filter((e) => e.ephemeral).length
  return { total, ephemeral, shown: visibleEvents.value.length }
})

function clear() {
  input.value = ''
}
function loadSample() {
  input.value = sampleStream
}
</script>

<template>
  <section class="page">
    <div class="pane left">
      <div class="pane-head">
        <h2>Paste Copilot JSON stream</h2>
        <div class="actions">
          <button @click="loadSample">sample</button>
          <button @click="clear" :disabled="!input">clear</button>
        </div>
      </div>
      <textarea
        v-model="input"
        spellcheck="false"
        placeholder="copilot -p &quot;hello&quot; --output-format json --stream on"
      />
      <p class="hint">
        One JSON event per line. Shell prompts and blank lines are ignored.
      </p>
    </div>

    <div class="pane right">
      <div class="pane-head">
        <h2>Timeline</h2>
        <label class="toggle">
          <input type="checkbox" v-model="showEphemeral" />
          show ephemeral ({{ counts.ephemeral }})
        </label>
      </div>
      <div v-if="parsed.parseErrors.length" class="errors">
        {{ parsed.parseErrors.length }} line{{ parsed.parseErrors.length === 1 ? '' : 's' }} failed to parse
      </div>
      <div v-if="visibleEvents.length === 0" class="empty">
        <template v-if="counts.total === 0">
          Paste output from <code>copilot --output-format json --stream on</code> on the left.
        </template>
        <template v-else>
          {{ counts.total }} event{{ counts.total === 1 ? '' : 's' }} parsed, all hidden as ephemeral. Toggle above.
        </template>
      </div>
      <div v-else class="timeline">
        <EventCard
          v-for="(ev, idx) in visibleEvents"
          :key="(ev.id as string | undefined) ?? idx"
          :event="ev"
          :aggregated="aggregated.get(((ev.data as Record<string, unknown> | undefined)?.messageId as string) ?? '')"
        />
      </div>
      <footer class="meta">
        {{ counts.shown }} shown · {{ counts.total }} total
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

.errors {
  background: rgba(248, 113, 113, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.3);
  color: var(--red);
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
}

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
