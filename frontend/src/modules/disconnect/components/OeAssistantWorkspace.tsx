"use client";

import ValidationChat from "@disconnect/components/ValidationChat";
import ValidationPipeline from "@disconnect/components/ValidationPipeline";
import AtomicActionsPanel from "@disconnect/components/AtomicActionsPanel";

// Stable reference so <ValidationPipeline>'s effect doesn't re-run on every
// render and reset the live pipeline (which would wipe in-progress steps).
const EMPTY_RESULT = { steps: [] };

/**
 * OeAssistantWorkspace — the OE Assistant (validation) page content.
 *
 * This is mounted persistently by the dashboard layout and only hidden with
 * CSS when the user navigates to another tab. Keeping it mounted prevents
 * CopilotKit from tearing down `ValidationChat`, which would otherwise
 * re-render historical tool-call widgets and replay ag-ui events on every
 * return to the OE Assistant tab.
 */
export default function OeAssistantWorkspace() {
  return (
    <div className="flex flex-col h-full">
      {/* Atomic Actions — primitive, individually testable steps */}
      <div className="px-6 pt-4 shrink-0">
        <AtomicActionsPanel />
      </div>
      {/* OE Assistant Pipeline */}
      <div className="px-6 pb-2 shrink-0">
        <ValidationPipeline result={EMPTY_RESULT} />
      </div>
      {/* Chat */}
      <div className="flex-1 min-h-[400px] px-6 pt-4 pb-2">
        <ValidationChat useCopilotApi open />
      </div>
    </div>
  );
}

