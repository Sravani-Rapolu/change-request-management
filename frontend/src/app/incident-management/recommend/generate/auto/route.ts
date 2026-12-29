import type { NextRequest } from "next/server";
import { proxyAutoGenerateRecommendation } from "@im-change-ui/api/incidentManagementProxy";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return proxyAutoGenerateRecommendation(request);
}
