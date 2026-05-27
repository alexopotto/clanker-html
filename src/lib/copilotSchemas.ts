import { z } from 'zod'

// Schemas describe the JSONL event stream emitted by:
//   copilot -p "..." --output-format json --stream on
//
// Shapes were derived by capturing live sessions; every event-specific
// `data` schema uses `.loose()` so extra fields don't break parsing
// when the CLI adds new fields.

const isoTimestamp = z.string()
const uuid = z.string()

const envelopeBase = {
  id: z.string(),
  timestamp: isoTimestamp,
  parentId: z.string().optional(),
  ephemeral: z.boolean().optional(),
}

// ---------- session.* ----------

const McpServer = z.object({
  name: z.string(),
  status: z.string(),
  source: z.string(),
})

export const SessionMcpServerStatusChanged = z.object({
  type: z.literal('session.mcp_server_status_changed'),
  data: z.object({
    serverName: z.string(),
    status: z.string(),
  }).loose(),
  ...envelopeBase,
})

export const SessionMcpServersLoaded = z.object({
  type: z.literal('session.mcp_servers_loaded'),
  data: z.object({
    servers: z.array(McpServer),
  }).loose(),
  ...envelopeBase,
})

export const SessionSkillsLoaded = z.object({
  type: z.literal('session.skills_loaded'),
  data: z.object({
    skills: z.array(z.unknown()),
  }).loose(),
  ...envelopeBase,
})

export const SessionToolsUpdated = z.object({
  type: z.literal('session.tools_updated'),
  data: z.object({
    model: z.string(),
  }).loose(),
  ...envelopeBase,
})

export const SessionInfo = z.object({
  type: z.literal('session.info'),
  data: z.object({
    infoType: z.string(),
    message: z.string(),
  }).loose(),
  ...envelopeBase,
})

export const SessionBackgroundTasksChanged = z.object({
  type: z.literal('session.background_tasks_changed'),
  data: z.object({}).loose(),
  ...envelopeBase,
})

// ---------- user.* ----------

export const UserMessage = z.object({
  type: z.literal('user.message'),
  data: z.object({
    content: z.string(),
    transformedContent: z.string().optional(),
    attachments: z.array(z.unknown()).optional(),
    supportedNativeDocumentMimeTypes: z.array(z.string()).optional(),
    interactionId: uuid.optional(),
    parentAgentTaskId: uuid.optional(),
  }).loose(),
  ...envelopeBase,
})

// ---------- assistant.* ----------

// `function` tools send arguments as a JSON object; `custom` tools (e.g.
// apply_patch) send them as a raw string. `type` likewise varies by tool
// kind ('function', 'custom', …), so we keep it permissive.
const ToolArguments = z.union([z.record(z.string(), z.unknown()), z.string()])

const ToolRequest = z.object({
  toolCallId: z.string(),
  name: z.string(),
  arguments: ToolArguments,
  type: z.string(),
  intentionSummary: z.string().optional(),
}).loose()

export const AssistantTurnStart = z.object({
  type: z.literal('assistant.turn_start'),
  data: z.object({
    turnId: z.string(),
    interactionId: uuid.optional(),
  }).loose(),
  ...envelopeBase,
})

export const AssistantTurnEnd = z.object({
  type: z.literal('assistant.turn_end'),
  data: z.object({
    turnId: z.string(),
  }).loose(),
  ...envelopeBase,
})

export const AssistantMessageStart = z.object({
  type: z.literal('assistant.message_start'),
  data: z.object({
    messageId: uuid,
  }).loose(),
  ...envelopeBase,
})

export const AssistantMessageDelta = z.object({
  type: z.literal('assistant.message_delta'),
  data: z.object({
    messageId: uuid,
    deltaContent: z.string(),
  }).loose(),
  ...envelopeBase,
})

export const AssistantMessage = z.object({
  type: z.literal('assistant.message'),
  data: z.object({
    messageId: uuid,
    model: z.string(),
    content: z.string(),
    toolRequests: z.array(ToolRequest).optional(),
    interactionId: uuid.optional(),
    turnId: z.string().optional(),
    outputTokens: z.number().optional(),
    requestId: z.string().optional(),
    reasoningOpaque: z.string().optional(),
    reasoningText: z.string().optional(),
  }).loose(),
  ...envelopeBase,
})

export const AssistantReasoning = z.object({
  type: z.literal('assistant.reasoning'),
  data: z.object({
    reasoningId: uuid,
    content: z.string(),
  }).loose(),
  ...envelopeBase,
})

export const AssistantReasoningDelta = z.object({
  type: z.literal('assistant.reasoning_delta'),
  data: z.object({
    reasoningId: uuid,
    deltaContent: z.string(),
  }).loose(),
  ...envelopeBase,
})

// ---------- tool.* ----------
//
// Per-tool argument shapes. Unknown tools fall back to a record so the
// timeline still renders something useful.

export const BashArgs = z.object({
  command: z.string(),
  description: z.string().optional(),
}).loose()

export const ViewArgs = z.object({
  path: z.string(),
  view_range: z.tuple([z.number(), z.number()]).optional(),
}).loose()

export const CreateArgs = z.object({
  path: z.string(),
  file_text: z.string(),
}).loose()

export const ReportIntentArgs = z.object({
  intent: z.string(),
}).loose()

export const KnownToolArgs = {
  bash: BashArgs,
  view: ViewArgs,
  create: CreateArgs,
  report_intent: ReportIntentArgs,
} as const

export type KnownToolName = keyof typeof KnownToolArgs

export const ToolExecutionStart = z.object({
  type: z.literal('tool.execution_start'),
  data: z.object({
    toolCallId: z.string(),
    toolName: z.string(),
    arguments: ToolArguments,
    turnId: z.string().optional(),
  }).loose(),
  ...envelopeBase,
})

const ToolResultSuccess = z.object({
  content: z.string(),
  detailedContent: z.string().optional(),
}).loose()

const ToolError = z.object({
  message: z.string(),
  code: z.string(),
}).loose()

// Streamed incrementally while a long-running tool is still executing.
export const ToolExecutionPartialResult = z.object({
  type: z.literal('tool.execution_partial_result'),
  data: z.object({
    toolCallId: z.string(),
    partialOutput: z.string(),
    turnId: z.string().optional(),
  }).loose(),
  ...envelopeBase,
})

export const ToolExecutionComplete = z.object({
  type: z.literal('tool.execution_complete'),
  data: z.object({
    toolCallId: z.string(),
    model: z.string().optional(),
    interactionId: uuid.optional(),
    turnId: z.string().optional(),
    success: z.boolean(),
    result: ToolResultSuccess.nullable().optional(),
    error: ToolError.nullable().optional(),
    toolTelemetry: z.record(z.string(), z.unknown()).optional(),
  }).loose(),
  ...envelopeBase,
})

// ---------- result (terminal event) ----------

const CodeChanges = z.object({
  linesAdded: z.number(),
  linesRemoved: z.number(),
  filesModified: z.array(z.string()),
}).loose()

export const ResultEvent = z.object({
  type: z.literal('result'),
  timestamp: isoTimestamp,
  sessionId: uuid,
  exitCode: z.number(),
  usage: z.object({
    premiumRequests: z.number().optional(),
    totalApiDurationMs: z.number().optional(),
    sessionDurationMs: z.number().optional(),
    codeChanges: CodeChanges.optional(),
  }).loose(),
}).loose()

// ---------- discriminated union ----------

export const CopilotEvent = z.discriminatedUnion('type', [
  SessionMcpServerStatusChanged,
  SessionMcpServersLoaded,
  SessionSkillsLoaded,
  SessionToolsUpdated,
  SessionInfo,
  SessionBackgroundTasksChanged,
  UserMessage,
  AssistantTurnStart,
  AssistantTurnEnd,
  AssistantMessageStart,
  AssistantMessageDelta,
  AssistantMessage,
  AssistantReasoning,
  AssistantReasoningDelta,
  ToolExecutionStart,
  ToolExecutionPartialResult,
  ToolExecutionComplete,
  ResultEvent,
])

export type CopilotEvent = z.infer<typeof CopilotEvent>

// Per-type aliases for narrow consumers.
export type AssistantMessageEvent = z.infer<typeof AssistantMessage>
export type AssistantMessageDeltaEvent = z.infer<typeof AssistantMessageDelta>
export type UserMessageEvent = z.infer<typeof UserMessage>
export type ToolExecutionStartEvent = z.infer<typeof ToolExecutionStart>
export type ToolExecutionCompleteEvent = z.infer<typeof ToolExecutionComplete>
export type ToolExecutionPartialResultEvent = z.infer<typeof ToolExecutionPartialResult>
export type ResultEventT = z.infer<typeof ResultEvent>
export type ToolRequestT = z.infer<typeof ToolRequest>
export type ToolArgumentsT = z.infer<typeof ToolArguments>

// Parse a single line against the discriminated union. Events with an
// unrecognized `type` surface as parse errors so the union stays strict.
export function parseEvent(
  raw: unknown,
): { ok: true; event: CopilotEvent } | { ok: false; error: string } {
  const result = CopilotEvent.safeParse(raw)
  if (result.success) return { ok: true, event: result.data }
  return { ok: false, error: result.error.message }
}
