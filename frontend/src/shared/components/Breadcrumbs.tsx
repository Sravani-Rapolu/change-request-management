"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getModuleByPathname, getNavigationLabel, humanizePathSegment } from "@shared/navigation/moduleNavigation";

function humanize(segment: string) {
  if (segment === "dashboard" || segment === "disconnect") return "Command Center";
  if (segment === "disconnecthome") return "Disconnect Home";
  return humanizePathSegment(segment);
}

export default function Breadcrumbs() {
  const pathname = usePathname() || "/";
  const parts = pathname.split("/").filter(Boolean);
  const moduleId = getModuleByPathname(pathname);
  const parentLabel = moduleId === "network-planning"
    ? "AskNetworkPlanning"
    : moduleId === "inventory"
    ? "AskInventory"
    : moduleId === "im-change-ui"
      ? "AskIMChange"
      : moduleId === "agent-catalog"
        ? "AskOps"
        : "AskDisconnect";
  const isDisconnectHome = pathname === "/disconnecthome";
  const parentCrumb = moduleId === "disconnect"
    ? { href: "/disconnecthome", label: "Disconnect Home" }
    : { href: "/home", label: parentLabel };

  const crumbs = [
    { href: "/", label: "Home" },
    ...(isDisconnectHome ? [] : [parentCrumb]),
    ...parts.map((p, i) => {
      const href = `/${parts.slice(0, i + 1).join("/")}`;
      const label = moduleId === "im-change-ui" && p === "incident"
        ? "Incident Management"
        : moduleId === "im-change-ui" && p === "change"
          ? "Change Management"
          : getNavigationLabel(href) ?? humanize(p);
      return {
        href,
        label,
      };
    }),
  ];

  return (
    <nav aria-label="Breadcrumb" className="px-6 pt-4">
      <ol className="flex items-center text-sm text-slate-500">
        {crumbs.map((c, i) => (
          <li key={c.href} className="flex items-center">
            {i > 0 && <ChevronRight className="w-4 h-4 mx-2 text-slate-300" />}
            {i < crumbs.length - 1 ? (
              <Link href={c.href} className="hover:underline text-slate-600">
                {c.label}
              </Link>
            ) : (
              <span className="text-slate-700">{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
