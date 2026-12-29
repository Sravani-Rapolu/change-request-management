import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphHttpAgent } from "@copilotkit/runtime/langgraph";

const AGENT_URL = process.env.NEXT_PUBLIC_API_URL + "/api/chat-ui-agent";

export const runtime = new CopilotRuntime({
  agents: {
    // Keep explicit registration order stable so runtime sync consistently exposes all agent ids.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    validation_agent: new LangGraphHttpAgent({ url: AGENT_URL }) as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    retry_validation_agent: new LangGraphHttpAgent({ url: AGENT_URL }) as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    disconnect_agent: new LangGraphHttpAgent({ url: AGENT_URL }) as any,
  },
});

export const serviceAdapter = new ExperimentalEmptyAdapter();

export const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
  runtime,
  serviceAdapter,
  endpoint: "/api/copilotkit",
});
