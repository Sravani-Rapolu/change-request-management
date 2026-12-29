import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphHttpAgent } from "@copilotkit/runtime/langgraph";

const AGENT_URL = process.env.NEXT_PUBLIC_API_URL + "/api/chat-ui-agent";

export const runtime = new CopilotRuntime({
  agents: {
    "disco-agent": new LangGraphHttpAgent({ url: AGENT_URL }) as any,
  },
});

export const serviceAdapter = new ExperimentalEmptyAdapter();

export const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
  runtime,
  serviceAdapter,
  endpoint: "/api/copilotkit/disco",
});
