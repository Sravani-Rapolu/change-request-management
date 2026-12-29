"use client";

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import {
  type AppModuleId,
  getModuleByPathname,
  getModuleMeta,
  getModuleNavigation,
} from "@shared/navigation/moduleNavigation";

export function useModuleNavigation(moduleId?: AppModuleId) {
  const pathname = usePathname() || "/";

  const resolvedModuleId = useMemo(
    () => moduleId ?? getModuleByPathname(pathname),
    [moduleId, pathname]
  );

  const moduleMeta = useMemo(() => getModuleMeta(resolvedModuleId), [resolvedModuleId]);
  const navItems = useMemo(() => getModuleNavigation(resolvedModuleId), [resolvedModuleId]);

  return {
    pathname,
    moduleId: resolvedModuleId,
    moduleMeta,
    navItems,
  };
}
