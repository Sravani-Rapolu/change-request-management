"use client";

import { useAppStore } from "@disconnect/store";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import { useModuleNavigation } from "@shared/navigation/useModuleNavigation";
import Link from "next/link";
import { LayoutDashboard, Menu, X } from "lucide-react";

const navIconById: Record<string, React.ComponentType<{ className?: string }>> = {
  "network-planning-root": LayoutDashboard,
};

export default function Sidebar() {
  const { role } = useCheckRole();
  const { currentUser, sidebarOpen, toggleSidebar } = useAppStore();
  const { pathname, navItems } = useModuleNavigation("network-planning");

  if (!currentUser) return null;

  return (
    <>
      <button
        onClick={toggleSidebar}
        className="lg:hidden fixed top-10 left-4 z-50 p-2 bg-white rounded-lg border border-sky-200 text-slate-700 shadow-sm"
      >
        {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-sky-200 flex flex-col transition-transform lg:translate-x-0 shadow-lg lg:shadow-none ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => !item.adminOnly || role === "admin")
            .map(({ id, route, label }) => {
              const Icon = navIconById[id] ?? LayoutDashboard;
              const isActive = pathname === route;
              return (
                <Link
                  key={route}
                  href={route}
                  prefetch={true}
                  className={`group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ease-in-out hover:scale-[1.02] active:scale-[0.98] ${
                    isActive
                      ? "bg-sky-100 text-blue-600"
                      : "text-slate-600 hover:text-slate-900 hover:bg-sky-50"
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0 group-hover:scale-110 transition-transform duration-200" />
                  {label}
                </Link>
              );
            })}
        </nav>
      </aside>
    </>
  );
}