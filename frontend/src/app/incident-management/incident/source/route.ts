import type { NextRequest } from "next/server";
import { proxyIncidentManagementBackend } from "@im-change-ui/api/incidentManagementProxy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyIncidentManagementBackend(request);
}
