import type { NextRequest } from "next/server";
import { proxyChangeRequestBackend } from "@im-change-ui/api/changeRequestProxy";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return proxyChangeRequestBackend(request);
}
