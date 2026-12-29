import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphHttpAgent } from "@copilotkit/runtime/langgraph";

// Catalog agents' "mcpServerEndpoint" is a Model Context Protocol server URL,
// not a LangGraph agent backend CopilotKit can connect to directly — reuse the
// same chat-ui-agent backend the static personas (disco-agent, askops-agent) use.
const AGENT_URL = process.env.NEXT_PUBLIC_API_URL + "/api/chat-ui-agent";

const serviceAdapter = new ExperimentalEmptyAdapter();

// Required for streaming in Next.js
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Next.js matches static siblings (disco, askops, inventory, ...) before this
// catch-all, so agent/connect for a brand-new catalog agent still lands here
// at /api/copilotkit/<agentId>, same shape as the static persona routes.
async function handleDynamicAgentRequest(req: Request, agentId: string) {
  const runtime = new CopilotRuntime({
    agents: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [agentId]: new LangGraphHttpAgent({ url: AGENT_URL }) as any,
    },
  });

  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime,
    serviceAdapter,
    endpoint: `/api/copilotkit/${agentId}`,
  });

  return handleRequest(req);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const { agentId } = await params;
  return handleDynamicAgentRequest(req, decodeURIComponent(agentId));
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const { agentId } = await params;
  return handleDynamicAgentRequest(req, decodeURIComponent(agentId));
}
