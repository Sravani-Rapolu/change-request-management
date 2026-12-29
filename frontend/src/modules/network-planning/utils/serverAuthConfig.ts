import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";

export type NetworkPlanningAuthSettings = {
  clientId: string;
  groupIds: string[];
  groupNames: string[];
};

function splitValues(value: string = ""): string[] {
  return value.split(",").map((entry) => entry.trim()).filter(Boolean);
}

export function getNetworkPlanningAuthSettings(origin: string): NetworkPlanningAuthSettings {
  const configurations = [
    parse(readFileSync(resolve(process.cwd(), "src/modules/network-planning/config/.env.development"))),
    parse(readFileSync(resolve(process.cwd(), "src/modules/network-planning/config/.env.production"))),
  ];
  const isLocalProduction = process.env.npm_lifecycle_event === "start:prod" &&
    new URL(origin).hostname === "localhost" &&
    splitValues(configurations[0].NETWORK_PLANNING_ORIGINS).includes(origin);
  const matches = isLocalProduction ? [configurations[1]] : configurations.filter(
    (candidate) => splitValues(candidate.NETWORK_PLANNING_ORIGINS).includes(origin),
  );
  if (matches.length !== 1) throw new Error("Unconfigured or ambiguous Network Planning origin");
  const config = matches[0];

  const clientId = config.NEXT_PUBLIC_NETWORK_PLANNING_CLIENT_ID?.trim();
  const groupIds = splitValues(config.NEXT_PUBLIC_NETWORK_PLANNING_GROUP_IDS);
  const groupNames = splitValues(config.NEXT_PUBLIC_NETWORK_PLANNING_GROUP_NAMES);
  const identifierPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!clientId || !identifierPattern.test(clientId) || groupIds.length !== 2 ||
      new Set(groupIds.map((group) => group.toLowerCase())).size !== 2 ||
      !groupIds.every((group) => identifierPattern.test(group)) || groupNames.length < 2) {
    throw new Error("Incomplete Network Planning authentication configuration");
  }
  return { clientId, groupIds, groupNames };
}