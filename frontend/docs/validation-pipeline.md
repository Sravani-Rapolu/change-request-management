# Validation Pipeline — Chat → Pipeline Integration

Purpose
- Explain how validation results produced by the chat/agent should be appended to the `ValidationPipeline` UI.

Flow (concise)
- User message → `agent.addMessage()` + `copilotkit.runAgent()` from `ValidationChat`.
- `useRenderToolCall` (e.g. `run_workflow`) renders `ToolCallPipelineBridge` which receives `status` and `result` for each tool call.
- `ToolCallPipelineBridge` calls `addToolPipeline(toolName)` on mount to register the pipeline.
- Bridge parsing order (first-match wins):
  1. Streaming events (`STEP_STARTED` / `STEP_FINISHED`) → `mapStreamingStepNameToStepId` → `updateToolPipelineStep(toolName, stepId, 'processing'|'completed')`.
  2. Structured validation results (fields like `bsd_validation_result`, `casper_circuit_status`) → `mapValidationSystemToStepId` + `mapValidationStatus` → `updateToolPipelineStep(...)`.
  3. Textual parsing (emoji/status lines or `Node X` blocks) → `parseTextBasedResult` → update steps.
  4. Fallback JSON parsing: look for step keys/variants → update statuses; if tool `status==='complete'` and no data, mark all completed.
- Store updates via `updateToolPipelineStep` → `ValidationPipeline` reads Zustand store and renders UI.

Recommended agent outputs (prioritized)
- Streaming events (best for progressive UI):
  - JSON streaming objects:
    { "type": "STEP_STARTED", "stepName": "casper_validation" }
    { "type": "STEP_FINISHED", "stepName": "casper_validation" }
  - Or nested: { "data": { "type":"STEP_FINISHED","stepName":"casper_validation" } }

- Structured validation result (preferred for final statuses):
```
{
  "bsd_validation_result": { "status": "PASSED" },
  "casper_circuit_status": { "status": "FAILED", "message": "Missing record" },
  "overall_validation_status": "FAILED"
}
```

- Textual result (human-friendly; include a parseable system chunk):
```
Node 1: BSD_COMMIT
Status: ✅ COMPLETED
Node 2: CASPER
Status: ❌ FAILED

SYSTEM: {"casper_circuit_status":{"status":"FAILED"}}
```

Mapping expectations (bridge maps to these step IDs)
- `casper` → `casper`
- `bsd` / `date` → `bsd_commit`
- `fusion` → `fusion`
- `core` → `core`
- `lims` → `lims`
- `eflow` → `eflow`
- `opsconsole` / `orion` → `orion`

Minimal checklist for reliable appending
- Call `resetAllPipelines()` before starting a new run (already used in `ValidationChat`).
- Ensure `useRenderToolCall` `name` matches the pipeline tool name (e.g., `run_workflow`).
- Agent should stream `STEP_STARTED` and `STEP_FINISHED` events for per-step updates.
- Agent should emit structured validation result fields (`*_validation_result`, `*_circuit_status`) when available.
- If using text responses, include an explicit `[SYSTEM: {...}]` JSON chunk with validation fields.
- Avoid only sending unstructured prose without any JSON or status tokens.

Short test payloads (copy into agent tests)
- Streaming start:
```
{"type":"STEP_STARTED","stepName":"casper_validation"}
```
- Structured final:
```
{"casper_circuit_status":{"status":"PASSED"},"bsd_validation_result":{"status":"FAILED","message":"Date mismatch"}}
```
- Friendly text + system chunk:
```
Casper check complete. [SYSTEM: {"casper_circuit_status":{"status":"PASSED"}}]
```

Troubleshooting
- If steps never update: verify `toolName` used by `useRenderToolCall` equals the pipeline's `toolName` and that `addToolPipeline` ran.
- If statuses flicker: check `shouldUpdateStepStatus` logic and ensure agent doesn't send weaker states after final states.

If you want, I can:
- add more example payloads covering partial streaming + final aggregation,
- update the bridge to accept a new step mapping, or
- add unit tests that simulate agent messages and assert pipeline store updates.
