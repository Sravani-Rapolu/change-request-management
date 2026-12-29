import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphHttpAgent } from "@copilotkit/runtime/langgraph";

const AGENT_URL = process.env.NEXT_PUBLIC_API_URL + "/askops";

export const runtime = new CopilotRuntime({
  agents: {
    askops_agent: new LangGraphHttpAgent({ url: AGENT_URL }) as any,
  },
});

export const serviceAdapter = new ExperimentalEmptyAdapter();

export const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
  runtime,
  serviceAdapter,
  endpoint: "/api/copilotkit/popup-chat",
});
