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

const COPILOTKIT_AGENT_ID_OVERRIDES: Record<string, string> = {
  disco: "disco-agent",
};

const serviceAdapter = new ExperimentalEmptyAdapter();

// Required for streaming in Next.js
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Lives under /api/copilotkit/agent/<agentId> (not /api/copilotkit/<agentId>)
// because a catalog agent's own id can collide with a static sibling folder
// name (e.g. an agent literally named "disco") — static routes always win
// over a catch-all at the same level, which would silently hijack the
// request into the wrong, incompatible runtime.
async function handleDynamicAgentRequest(req: Request, agentId: string) {
  const runtimeAgentId = COPILOTKIT_AGENT_ID_OVERRIDES[agentId] ?? agentId;
  const runtime = new CopilotRuntime({
    agents: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [runtimeAgentId]: new LangGraphHttpAgent({ url: AGENT_URL }) as any,
    },
  });

  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime,
    serviceAdapter,
    endpoint: `/api/copilotkit/agent/${agentId}`,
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
