import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const AGENTS = [
  {
    name: "GREEN_QCC_DisconnectAgent",
    id: "GREEN_QCC_DisconnectAgent",
    display_name: "GREEN_QCC_DisconnectAgent",
    description:
      "Multi-step circuit disconnect execution agent. Orchestrates the end-to-end disconnect order workflow across SDP, UDL, and Kafka after a validated ticket has been approved.",
    version: "1.0",
    source_file: "src/agents/green_disconnectorder_agent.py",
    entry_function: "agent_disconnect_green_qcc",
  },
  {
    name: "GREEN_QCC_ValidationAgent",
    id: "GREEN_QCC_ValidationAgent",
    display_name: "GREEN_QCC_ValidationAgent",
    description:
      "Multi-system circuit disconnect validation agent. Orchestrates validation across 7 downstream systems (OpsConsole, BSD, CASPER, CORE, LIMS, eFlow, Fusion), surfaces exceptions, and guides human-in-the-loop approval decisions.",
    version: "1.0",
    source_file: "src/agents/green_validation_agent.py",
    entry_function: "agent_validation_green_qcc",
  },
];

export async function GET() {
  return NextResponse.json(AGENTS);
}
