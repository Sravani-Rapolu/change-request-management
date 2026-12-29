import type { NextRequest } from "next/server";
import { proxyIncidentRecommendation } from "@im-change-ui/api/incidentManagementProxy";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ incidentNumber: string }> }
) {
  const { incidentNumber } = await params;
  return proxyIncidentRecommendation(request, incidentNumber);
}
