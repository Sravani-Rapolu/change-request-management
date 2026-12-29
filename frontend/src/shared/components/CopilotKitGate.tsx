"use client";

import React, { useMemo } from "react";
import { CopilotKit } from "@copilotkit/react-core";
import { useAuthStore } from "@disconnect/store/authStore";
import { useAppStore } from "@disconnect/store";
import { usePathname } from "next/navigation";

/**
 * CopilotKitGate – Renders the CopilotKit provider ONLY after the user is
 * fully authenticated. This prevents CopilotKit from initializing its v2 core,
 * opening WebSocket connections, or registering agents before a valid session exists.
 *
 * It also ensures:
 * - No re-render loops (stable props via useMemo)
 * - The Inspector panel is bound to the single CopilotKit core instance
 * - Agent registration order is deterministic (defined server-side in _runtime.ts)
 *
 * The `key` prop is driven by `copilotSessionKey` from the Zustand store.
 * Incrementing it force-remounts the entire CopilotKit provider, creating a
 * fresh agent, thread, and message history — used to recover from fatal
 * stream errors (e.g. INCOMPLETE_STREAM / RUN_ERROR).
 */
export default function CopilotKitGate({ children }: { children: React.ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const copilotSessionKey = useAppStore((s) => s.copilotSessionKey);

  // Stable agent prop — CopilotKit uses this as the default agent for the session.
  // All agents are registered server-side in /api/copilotkit/_runtime.ts.
  const agent = useMemo(() => "validation_agent", []);

  const pathname = usePathname();
  const isChatPage = pathname === "/disconnect/validation" || pathname === "/home";

  // Only mount CopilotKit when the user session is established.
  if (status !== "authenticated") {
    return <>{children}</>;
  }

  return (
    <div>
      <CopilotKit
      key={copilotSessionKey}
        runtimeUrl="/api/copilotkit"
        agent={agent}
        enableInspector={false}
      >
        {children}
        {/* {!isChatPage && (

          <div className="fixed bottom-4 right-4 z-50">
            <CopilotPopup header="bg-blue-600 text-white"
              agentId="askops_agent"
              labels={{ modalHeaderTitle: "🤖 Ask Ops" }}
              key={pathname}
              style={{ opacity: "inherit !important" }}
            />
          </div>
        )} */}
      </CopilotKit>

      {!isChatPage && (
      //   <CopilotKit
      //   runtimeUrl="/api/copilotkit/popup-chat"
      //   agent={askagent}
      //   enableInspector={false}
      // >
        <div className="fixed bottom-4 right-4 z-50">
          {/* <CopilotPopup header="bg-blue-600 text-white"
            agentId="askops_agent"
            labels={{ modalHeaderTitle: "🤖 Ask Ops" }}
            key={pathname}
          /> */}
          <div className="chat-container fixed bottom-6 right-6 z-50">
            {/* <AskOpsPoupChat /> */}
          </div>
        </div>
      // </CopilotKit>
      )}
    </div>
  );
}
