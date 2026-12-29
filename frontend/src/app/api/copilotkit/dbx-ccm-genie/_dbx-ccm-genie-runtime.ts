import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphHttpAgent } from "@copilotkit/runtime/langgraph";

const AGENT_URL = process.env.NEXT_PUBLIC_API_URL + "/dbx-ccm-agent";

export const runtime = new CopilotRuntime({
  agents: {
    "dbx-ccm-agent": new LangGraphHttpAgent({ url: AGENT_URL }) as any,
  },
});

export const serviceAdapter = new ExperimentalEmptyAdapter();

export const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
  runtime,
  serviceAdapter,
  endpoint: "/api/copilotkit/dbx-ccm-genie",
});
