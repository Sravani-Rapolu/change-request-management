import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphHttpAgent } from "@copilotkit/runtime/langgraph";

// No dedicated Inventory/DEMARC chat backend exists yet — reuse the AskOps
// agent backend, but register it under its own agent id so AskInventory gets
// its own CopilotKit agent, thread history, and selectable nav state (same as disco).
const AGENT_URL = process.env.NEXT_PUBLIC_API_URL + "/askops";

export const runtime = new CopilotRuntime({
  agents: {
    "inventory-agent": new LangGraphHttpAgent({ url: AGENT_URL }) as any,
  },
});

export const serviceAdapter = new ExperimentalEmptyAdapter();

export const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
  runtime,
  serviceAdapter,
  endpoint: "/api/copilotkit/inventory",
});
