import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";

export type OrderEntryAuthSettings = {
  clientId: string;
  environment: "nonprod" | "prod";
  accessClaims: string[];
};

function splitValues(value: string = ""): string[] {
  return value.split(",").map((entry) => entry.trim()).filter(Boolean);
}

export function getOrderEntryAuthSettings(origin: string): OrderEntryAuthSettings {
  const configurations = [
    {
      environment: "nonprod" as const,
      values: parse(readFileSync(resolve(process.cwd(), "src/modules/order-entry/config/.env.development"))),
    },
    {
      environment: "prod" as const,
      values: parse(readFileSync(resolve(process.cwd(), "src/modules/order-entry/config/.env.production"))),
    },
  ];
  const isLocalProduction = process.env.npm_lifecycle_event === "start:prod" &&
    new URL(origin).hostname === "localhost" &&
    splitValues(configurations[0].values.ORDER_ENTRY_ORIGINS).includes(origin);
  const matches = isLocalProduction ? [configurations[1]] : configurations.filter(
    ({ values }) => splitValues(values.ORDER_ENTRY_ORIGINS).includes(origin),
  );
  if (matches.length !== 1) throw new Error("Unconfigured or ambiguous Order Entry origin");

  const { environment, values } = matches[0];
  const clientId = values.NEXT_PUBLIC_ORDER_ENTRY_CLIENT_ID?.trim();
  const accessClaims = splitValues(values.NEXT_PUBLIC_ORDER_ENTRY_ACCESS_CLAIMS);
  const identifierPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!clientId || !identifierPattern.test(clientId) || accessClaims.length !== 4 ||
      new Set(accessClaims.map((claim) => claim.toLowerCase())).size !== accessClaims.length) {
    throw new Error("Incomplete Order Entry authentication configuration");
  }

  return { clientId, environment, accessClaims };
}
