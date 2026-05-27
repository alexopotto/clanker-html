import {
  parseEvent,
  type AssistantMessageEvent,
  type CopilotEvent,
  type ResultEventT,
  type ToolExecutionCompleteEvent,
  type ToolExecutionStartEvent,
  type UserMessageEvent,
} from './copilotSchemas'

export type {
  CopilotEvent,
  AssistantMessageEvent,
  ResultEventT as ResultEvent,
  ToolExecutionCompleteEvent,
  ToolExecutionStartEvent,
  UserMessageEvent,
} from './copilotSchemas'

export type ParseResult = {
  events: CopilotEvent[]
  skippedLines: number
  parseErrors: { line: number; raw: string; error: string }[]
}

export function parseCopilotStream(input: string): ParseResult {
  const events: CopilotEvent[] = []
  const parseErrors: ParseResult['parseErrors'] = []
  let skippedLines = 0

  const lines = input.split(/\r?\n/)
  lines.forEach((line, idx) => {
    const trimmed = line.trim()
    if (!trimmed) return
    if (!trimmed.startsWith('{')) {
      skippedLines += 1
      return
    }
    let json: unknown
    try {
      json = JSON.parse(trimmed)
    } catch (err) {
      parseErrors.push({
        line: idx + 1,
        raw: trimmed.slice(0, 120),
        error: err instanceof Error ? err.message : String(err),
      })
      return
    }
    const result = parseEvent(json)
    if (result.ok) {
      events.push(result.event)
    } else {
      parseErrors.push({
        line: idx + 1,
        raw: trimmed.slice(0, 120),
        error: result.error,
      })
    }
  })

  return { events, skippedLines, parseErrors }
}

export type EventCategory = 'session' | 'user' | 'assistant' | 'tool' | 'result' | 'other'

export function categorize(event: CopilotEvent): EventCategory {
  const t = event.type
  if (t === 'result') return 'result'
  if (t.startsWith('session.')) return 'session'
  if (t.startsWith('user.')) return 'user'
  if (t.startsWith('assistant.')) return 'assistant'
  if (t.startsWith('tool.')) return 'tool'
  return 'other'
}

export function formatTime(ts?: string): string {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ts
  return d.toLocaleTimeString(undefined, { hour12: false })
}

const truncate = (s: string, n = 160) => (s.length > n ? s.slice(0, n) + '…' : s)

export function summarize(event: CopilotEvent): string {
  switch (event.type) {
    case 'session.mcp_server_status_changed':
      return `${event.data.serverName} → ${event.data.status}`
    case 'session.mcp_servers_loaded': {
      const n = event.data.servers.length
      return `${n} server${n === 1 ? '' : 's'} loaded`
    }
    case 'session.skills_loaded': {
      const n = event.data.skills.length
      return `${n} skill${n === 1 ? '' : 's'} loaded`
    }
    case 'session.tools_updated':
      return `model: ${event.data.model}`
    case 'session.info':
      return `${event.data.infoType}: ${event.data.message}`
    case 'session.background_tasks_changed':
      return 'background tasks changed'
    case 'user.message':
      return truncate(event.data.content)
    case 'assistant.turn_start':
      return `turn ${event.data.turnId} started`
    case 'assistant.turn_end':
      return `turn ${event.data.turnId} ended`
    case 'assistant.message_start':
      return `message ${shortId(event.data.messageId)} started`
    case 'assistant.message_delta':
      return truncate(event.data.deltaContent)
    case 'assistant.message': {
      const tokens = event.data.outputTokens
      const calls = event.data.toolRequests?.length ?? 0
      const parts: string[] = []
      if (event.data.content) parts.push(truncate(event.data.content, 100))
      if (calls > 0) parts.push(`${calls} tool call${calls === 1 ? '' : 's'}`)
      if (tokens != null) parts.push(`${tokens} tok`)
      return parts.join(' · ') || 'assistant message'
    }
    case 'assistant.reasoning':
      return truncate(event.data.content)
    case 'assistant.reasoning_delta':
      return truncate(event.data.deltaContent)
    case 'tool.execution_start':
      return `${event.data.toolName}(${formatToolArgs(event.data.arguments)})`
    case 'tool.execution_partial_result':
      return truncate(event.data.partialOutput, 120)
    case 'tool.execution_complete': {
      if (event.data.success) {
        const content = event.data.result?.content
        return content ? truncate(content, 120) : 'ok'
      }
      return event.data.error?.message ?? 'failed'
    }
    case 'result': {
      const u = event.usage
      const parts: string[] = []
      if (u.premiumRequests != null) parts.push(`${u.premiumRequests} req`)
      if (u.totalApiDurationMs != null) parts.push(`${(u.totalApiDurationMs / 1000).toFixed(2)}s api`)
      if (u.sessionDurationMs != null) parts.push(`${(u.sessionDurationMs / 1000).toFixed(2)}s total`)
      return parts.length ? parts.join(' · ') : 'session result'
    }
    default: {
      const _exhaustive: never = event
      return (_exhaustive as { type: string }).type
    }
  }
}

function formatToolArgs(args: string | Record<string, unknown>): string {
  if (typeof args === 'string') return truncate(args, 80)
  const [first] = Object.entries(args)
  if (!first) return ''
  const [key, val] = first
  const str = typeof val === 'string' ? val : JSON.stringify(val)
  return truncate(`${key}: ${str}`, 80)
}

function shortId(id: string): string {
  return id.slice(0, 8)
}

export type AggregatedAssistantMessage = {
  messageId: string
  content: string
  model?: string
  outputTokens?: number
}

// Walk events, merge `assistant.message_delta` events that share a messageId
// with their final `assistant.message`, so the timeline can show one bubble
// instead of dozens of partial deltas.
export function aggregateAssistantMessages(
  events: CopilotEvent[],
): Map<string, AggregatedAssistantMessage> {
  const map = new Map<string, AggregatedAssistantMessage>()
  for (const ev of events) {
    if (ev.type === 'assistant.message_start') {
      const id = ev.data.messageId
      if (!map.has(id)) map.set(id, { messageId: id, content: '' })
    } else if (ev.type === 'assistant.message_delta') {
      const id = ev.data.messageId
      const entry = map.get(id) ?? { messageId: id, content: '' }
      entry.content += ev.data.deltaContent
      map.set(id, entry)
    } else if (ev.type === 'assistant.message') {
      const id = ev.data.messageId
      map.set(id, {
        messageId: id,
        content: ev.data.content || map.get(id)?.content || '',
        model: ev.data.model,
        outputTokens: ev.data.outputTokens,
      })
    }
  }
  return map
}

// Pair a tool.execution_complete with the tool.execution_start that
// emitted it (by toolCallId). Useful for the UI to show args + result
// together.
export function pairToolExecutions(events: CopilotEvent[]): Map<
  string,
  { start?: ToolExecutionStartEvent; complete?: ToolExecutionCompleteEvent }
> {
  const map = new Map<
    string,
    { start?: ToolExecutionStartEvent; complete?: ToolExecutionCompleteEvent }
  >()
  for (const ev of events) {
    if (ev.type === 'tool.execution_start') {
      const id = ev.data.toolCallId
      map.set(id, { ...map.get(id), start: ev })
    } else if (ev.type === 'tool.execution_complete') {
      const id = ev.data.toolCallId
      map.set(id, { ...map.get(id), complete: ev })
    }
  }
  return map
}

// Narrow helpers exported for templates that want explicit guards.
export const isAssistantMessage = (e: CopilotEvent): e is AssistantMessageEvent =>
  e.type === 'assistant.message'
export const isUserMessage = (e: CopilotEvent): e is UserMessageEvent =>
  e.type === 'user.message'
export const isResult = (e: CopilotEvent): e is ResultEventT => e.type === 'result'
export const isToolStart = (e: CopilotEvent): e is ToolExecutionStartEvent =>
  e.type === 'tool.execution_start'
export const isToolComplete = (e: CopilotEvent): e is ToolExecutionCompleteEvent =>
  e.type === 'tool.execution_complete'

// ---------- reasoning aggregation ----------

export type AssistantReasoningEvent = Extract<CopilotEvent, { type: 'assistant.reasoning' }>

export type AggregatedReasoning = {
  reasoningId: string
  content: string
}

export function aggregateReasoningContent(
  events: CopilotEvent[],
): Map<string, AggregatedReasoning> {
  const map = new Map<string, AggregatedReasoning>()
  for (const ev of events) {
    if (ev.type === 'assistant.reasoning_delta') {
      const id = ev.data.reasoningId
      const entry = map.get(id) ?? { reasoningId: id, content: '' }
      entry.content += ev.data.deltaContent
      map.set(id, entry)
    } else if (ev.type === 'assistant.reasoning') {
      const id = ev.data.reasoningId
      map.set(id, {
        reasoningId: id,
        content: ev.data.content || map.get(id)?.content || '',
      })
    }
  }
  return map
}

// ---------- session summary ----------

export type SessionSummary = {
  turns: number
  toolCalls: number
  model: string | null
  apiDurationMs: number | null
  sessionDurationMs: number | null
  exitCode: number | null
  linesAdded: number | null
  linesRemoved: number | null
  filesModified: string[] | null
}

export function computeSessionSummary(events: CopilotEvent[]): SessionSummary {
  let turns = 0
  let toolCalls = 0
  let model: string | null = null
  let apiDurationMs: number | null = null
  let sessionDurationMs: number | null = null
  let exitCode: number | null = null
  let linesAdded: number | null = null
  let linesRemoved: number | null = null
  let filesModified: string[] | null = null

  for (const ev of events) {
    if (ev.type === 'assistant.turn_start') turns++
    if (ev.type === 'tool.execution_start') toolCalls++
    if (ev.type === 'session.tools_updated') model = ev.data.model
    if (ev.type === 'assistant.message' && !model) model = ev.data.model
    if (ev.type === 'result') {
      apiDurationMs = ev.usage.totalApiDurationMs ?? null
      sessionDurationMs = ev.usage.sessionDurationMs ?? null
      exitCode = ev.exitCode
      const cc = ev.usage.codeChanges
      if (cc) {
        linesAdded = cc.linesAdded
        linesRemoved = cc.linesRemoved
        filesModified = cc.filesModified
      }
    }
  }

  return { turns, toolCalls, model, apiDurationMs, sessionDurationMs, exitCode, linesAdded, linesRemoved, filesModified }
}
