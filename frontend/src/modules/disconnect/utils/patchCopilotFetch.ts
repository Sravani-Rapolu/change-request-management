// src/lib/patchCopilotFetch.ts
// Utility to globally patch fetch for /api/copilotkit requests
// Ensures Content-Type is application/json, body is stringified, and Bearer token is injected

import { acquireToken } from "@disconnect/utils/httpClient";

type CopilotRequestBody = {
  body?: {
    threadId?: string;
    messageId?: string;
    messages?: Array<{ id?: string }>;
  };
  threadId?: string;
  messageId?: string;
  messages?: Array<{ id?: string }>;
};

function extractThreadAndMessageId(rawBody: BodyInit | null | undefined): {
  threadId?: string;
  messageId?: string;
} {
  if (!rawBody || typeof rawBody !== "string") {
    return {};
  }

  try {
    const parsed = JSON.parse(rawBody) as CopilotRequestBody;
    const payload = parsed.body ?? parsed;

    return {
      threadId: payload.threadId,
      messageId: payload.messageId ?? payload.messages?.[payload.messages.length - 1]?.id,
    };
  } catch {
    return {};
  }
}

// Extend Window interface for TypeScript
declare global {
  interface Window {
    __copilotkitFetchPatched?: boolean;
  }
}

export function patchCopilotFetch() {
  if (typeof window !== 'undefined' && !window.__copilotkitFetchPatched) {
    const originalFetch = window.fetch;
    window.fetch = async (input, init = {}) => {
      if (typeof input === 'string' && input.includes('/api/copilotkit')) {
        // Short-circuit the threads endpoint — our server always returns { threads: [] }
        // because thread persistence is handled by the LangGraph backend, not the UI.
        // Bypassing the network here eliminates the cascade of canceled GET /threads
        // requests that occur during rapid re-renders on page navigation.
        if (input.includes('/api/copilotkit/threads')) {
          return new Response(JSON.stringify({ threads: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        // Safely convert existing headers to a plain object (Headers instances
        // are not spreadable – Object.fromEntries preserves all entries).
        const existing: Record<string, string> =
          init.headers instanceof Headers
            ? Object.fromEntries(init.headers.entries())
            : Array.isArray(init.headers)
              ? Object.fromEntries(init.headers)
              : (init.headers as Record<string, string>) || {};

        init.headers = {
          ...existing,
          'Content-Type': 'application/json',
        };
        if (init.body && typeof init.body !== 'string') {
          init.body = JSON.stringify(init.body);
        }

        const { threadId, messageId } = extractThreadAndMessageId(init.body);
        if (threadId) {
          (init.headers as Record<string, string>)["X-Thread-Id"] = threadId;
        }
        if (messageId) {
          (init.headers as Record<string, string>)["X-Message-Id"] = messageId;
        }

        // Inject Bearer token
        try {
          const token = await acquireToken();
          if (token) {
            (init.headers as Record<string, string>)["Authorization"] = `Bearer ${token}`;
          }
        } catch (e) {
          // Optionally log or handle token acquisition errors
          // console.error("Failed to acquire token for CopilotKit fetch", e);
        }
      }
      return originalFetch(input, init);
    };
    window.__copilotkitFetchPatched = true;
  }
}
