# Agent UI

How the chat shows what agents do, and which standards it follows.

| Layer | Standard | In Agent Studio |
| --- | --- | --- |
| Transport (agent → UI events) | AI SDK UI message stream (same event model as AG-UI: text, reasoning, tool-call start/args/result, interrupts, custom data) | LangGraph `stream(["values","messages","custom"])` → `@ai-sdk/langchain` `toUIMessageStream` → `useChat` |
| Components | Vercel AI Elements anatomy (Message, Tool, Confirmation, Reasoning, Shimmer, Task) | Built in our own CSS design system in `src/components/agent-ui/` |
| Generative UI | A2UI v0.9.1 (basic catalog subset) | `ui__render` tool → `A2uiSurface` renderer |
| Approvals | LangChain `humanInTheLoopMiddleware` interrupts ↔ AI SDK tool approvals | Approve / Decline on the call card; resumes the LangGraph thread |

## What the chat shows

- **Tool calls**: who (agent avatar and name), what (tool), state (Preparing, Running,
  Needs approval, Done, Failed, Declined), duration and credits, and a collapsible body with
  parameters as a key/value list and the result (Markdown, or pretty JSON).
- **Agent hand-offs**: calls to a subagent's `delegate` tool read as "Handed off to …", with
  the task quoted and the subagent's reply below.
- **Approvals**: calls that wait for the user are highlighted with the parameters open and
  Approve / Decline buttons; the composer hint changes while one is pending.
- **Reasoning**: collapsible, when the model streams it.
- **Run timeline** (right panel, or the Timeline button on small screens): every model step
  (model, tokens, time, credits) and tool call in order, plus the agents used in the chat.
- **Per-answer summary**: calls, agents and credits, with a copy button.

Durations and credits come from custom stream parts the server writes:
`data-usage` (one per model call, from the metering middleware) and `data-tool-meta` (one per
tool call, keyed by the tool call id).

## Generative UI with A2UI

The orchestrator can call `ui__render` to show options, a short form or a checklist instead
of a long text answer. The input is an A2UI surface: a flat list of components with ids (one
is `root`), children by id or a data-bound template, and a data model.

Supported catalog: Text (h1–h5, body, caption), Row, Column, List (static or template), Card,
Divider, Button (with `action.event`), TextField, CheckBox, ChoicePicker. Anything else is
rejected and the model is told what to fix. The renderer draws only these components with our
own styles: no agent HTML, scripts, images or styles reach the page.

A button sends the A2UI action (name, surface, source component, resolved context, timestamp)
back as the user's next message, prefixed `[a2ui-action]`; the chat shows it as "Chose …".

## Next steps

- **MCP Apps** (`io.modelcontextprotocol/ui`): render `ui://` resources from user MCP servers in
  a sandboxed iframe with the app bridge.
- **AG-UI endpoint**: expose the orchestrator as an AG-UI agent so other front ends (e.g.
  CopilotKit) can drive it.
- **Saved chats**: `ChatPanel` already accepts `initialMessages`; persist threads per user.
