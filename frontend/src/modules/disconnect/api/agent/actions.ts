import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface AtomicAction {
  id: string;
  verb: string;
  noun: string;
  description: string;
  example: string;
  parameters: { name: string; required: boolean; type: string; enum?: string[]; description: string }[];
}

export const ATOMIC_ACTIONS: AtomicAction[] = [
  {
    id: "lookup",
    verb: "lookup",
    noun: "ticket",
    description: "Fetch full details for a specific ticket or disconnect order by ID",
    example: "lookup INC-2045734",
    parameters: [
      { name: "ticket_id", required: true, type: "string", description: "Ticket or order ID (e.g. INC-2045734, DC-2026-004)" },
    ],
  },
  {
    id: "list",
    verb: "list",
    noun: "queue",
    description: "List all orders currently in a specific queue",
    example: "list approval",
    parameters: [
      {
        name: "queue",
        required: true,
        type: "string",
        enum: ["approval", "exception", "completed", "validation"],
        description: "Queue name to list",
      },
    ],
  },
  {
    id: "status",
    verb: "status",
    noun: "system",
    description: "Check the current reachability and operational status of a validation system",
    example: "status CASPER",
    parameters: [
      {
        name: "system",
        required: true,
        type: "string",
        enum: ["ORION", "BSD", "CASPER", "CORE", "LIMS", "eFlow", "Fusion"],
        description: "Validation system name",
      },
    ],
  },
  {
    id: "check",
    verb: "check",
    noun: "field",
    description: "Check the value of a specific field on a ticket",
    example: "check circuit_type INC-2045734",
    parameters: [
      {
        name: "field",
        required: true,
        type: "string",
        enum: ["circuit_type", "priority", "status", "customer_name", "requested_disconnect_date", "assigned_team"],
        description: "Field name to inspect",
      },
      { name: "ticket_id", required: true, type: "string", description: "Ticket or order ID" },
    ],
  },
];

export async function GET() {
  return NextResponse.json({ actions: ATOMIC_ACTIONS });
}
