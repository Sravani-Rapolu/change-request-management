"use client";

import { useAppStore } from "@disconnect/store";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CheckCircle2,
  AlertTriangle,
  CircleCheck,
  MessageSquareText,
  BarChart3,
  Menu,
  CirclePause,
  XCircle,
  X,
  Bot,
  ListChecks,
} from "lucide-react";

const navItems = [
  { href: "/disconnect/validation", label: "OE Assistant", icon: MessageSquareText },
  { href: "/disconnect", label: "Command Center", icon: LayoutDashboard },
  { href: "/disconnect/approval", label: "Approval Queue", icon: CheckCircle2 },
  { href: "/disconnect/exceptions", label: "Exception Queue", icon: AlertTriangle },
  { href: "/disconnect/onhold", label: "On Hold Queue", icon: CirclePause },
  { href: "/disconnect/rejected", label: "Rejected Queue", icon: XCircle },
  { href: "/disconnect/completed", label: "Completed Queue", icon: CircleCheck },
  { href: "/disconnect/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/disconnect/agent", label: "Agent Explorer", icon: Bot },
];

const adminNavItems = [
  { href: "/dashboard/reasons", label: "Status Reasons", icon: ListChecks },
];

export default function Sidebar() {
  const { role } = useCheckRole();
  const { currentUser, sidebarOpen, toggleSidebar } = useAppStore();
  const pathname = usePathname();

  if (!currentUser) return null;

  return (
    <>
      {/* Mobile toggle */}
      <button
        onClick={toggleSidebar}
        className="lg:hidden fixed top-10 left-4 z-50 p-2 bg-white rounded-lg border border-sky-200 text-slate-700 shadow-sm"
      >
        {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-sky-200 flex flex-col transition-transform lg:translate-x-0 shadow-lg lg:shadow-none ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo */}
        {/* <div className="p-4 border-b border-sky-200">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Lumen Logo" width={110} height={36} />
            <div>
              <h1 className="font-bold text-slate-900 text-sm leading-tight">
                Disconnect Ops
              </h1>
              <p className="text-[11px] text-slate-500">Enterprise Platform</p>
            </div>
          </div>
        </div> */}

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(({ href, label, icon: Icon }) => {
              const isActive = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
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

          {role === "admin" && (
            <>
              <p className="px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Administration
              </p>
              {adminNavItems.map(({ href, label, icon: Icon }) => {
                const isActive = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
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
            </>
          )}
        </nav>

        {/* User section */}
        {/* <div className="p-3 border-t border-sky-200"> */}
          {/* <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-600">
              {currentUser.avatar || currentUser.name.charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">
                {currentUser.name}
              </p>
              <p className="text-xs text-slate-500">
                {ROLE_LABELS[currentUser.role]} - {currentUser.orderingSystem}
              </p>
            </div>
          </div> */}
          {/* <div className="flex gap-1 mt-2">
            <Link
              href="/dashboard/settings"
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-500 hover:text-slate-900 hover:bg-sky-50 rounded-lg transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </Link>
            <button
              onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div> */}
        {/* </div> */}
      </aside>
    </>
  );
}
