"use client";

import { LogOut } from "lucide-react";
import UserCard from "./UserCard";
import { useState, useEffect, useMemo } from "react";
import { checkCopilotKitConnection } from "@disconnect/utils/copilotkit";
import { usePathname, useRouter } from "next/navigation";
import { StorageUtils } from '@disconnect/utils/storageUtils';
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import { useAuth } from "@disconnect/utils/auth-context";
import { useAuthStore } from "@disconnect/store/authStore";
import { LayoutGrid, MessageCircle } from "lucide-react";
import { getModuleByPathname, getModuleMeta } from "@shared/navigation/moduleNavigation";

export default function Header() {
  const { logout } = useAuth();
  const authAccount = useAuthStore((s) => s.account);
  const [isAgentConnected, setIsAgentConnected] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const checkConnection = async () => {
      try {
        const isConnected = await checkCopilotKitConnection();
        setIsAgentConnected(isConnected);
      } catch (error) {
        console.error("Failed to check CopilotKit connection:", error);
        setIsAgentConnected(false);
      }
    };

    checkConnection();
  }, []);

const clearAskOpsStorage = () => {
  localStorage.removeItem("askops-chat-history-v11");
  localStorage.removeItem("askops-selected-agent");
};

  const handleLogout = () => {
    StorageUtils.safeRemoveSessionItem("selectedRole");
    StorageUtils.safeRemoveSessionItem("selectedNetwork");
    clearAskOpsStorage();
    logout();
  };
  const router = useRouter();
  const activeModule = getModuleByPathname(pathname || "/");
  const activeModuleMeta = getModuleMeta(activeModule);
  const appName = activeModuleMeta.title;
  const subtitle = activeModuleMeta.subtitle;

  // Use auth store for user info
  const { role } = useCheckRole();
  const selectedRole = typeof window !== "undefined" ? sessionStorage.getItem("selectedRole") || "" : "";
  const userInfo = useMemo(() => ({
    avatar: authAccount?.avatar || "",
    name: authAccount?.displayName || "Unknown User",
    role: role || "user",
    selectedRole: selectedRole,
    networkEcosystem: typeof window !== "undefined" ? sessionStorage.getItem("selectedNetwork") || undefined : undefined,
  }), [authAccount?.displayName, authAccount?.avatar, role, selectedRole]);

  const ROLE_LABELS = {
    admin: "Admin",
    user: "User",
  };

  const StatusIndicator = ({ isActive }: { isActive: boolean }) => {
    // Do not display on the home page
    // if (pathname === "/home") return null;


    return (
      <div className="flex items-center gap-2 mt-2">
        <div
          className={`w-2 h-2 rounded-full transition-colors duration-200 ${isActive ? "bg-emerald-500" : "bg-red-500"}`}
        />
        <span className={`text-xs transition-colors duration-200 ${isActive ? "text-emerald-600" : "text-red-600"}`}>
          {isActive ? "Agent Connected" : "Agent Not Detected"}
        </span>
      </div>
    );
  };
  const isAskOps = activeModule === "home";
  const isDisconnect = activeModule === "disconnect";
  const isAskInventory = activeModule === "inventory";

  const handleClick = () => {

    if (isAskOps) {
      handleDisconnectOperations();
    } else {
      handleAskDisconnect();
    }
  };

  const handleDisconnectOperations = () => {
    router.push(getModuleMeta("disconnect").defaultRoute);
  }

  const handleAskDisconnect = () => {
    router.push(getModuleMeta("home").defaultRoute);
  };

  const handleAgentCatalog = () => {
    router.push("/agent-catalog");
  };


  return (
    <header className="bg-white border-b border-sky-200 shadow-sm shrink-0">
      <div className="px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* <Image src="/logo.png" alt="Lumen Logo" width={120} height={40} priority /> */}
          <svg viewBox="0 0 145 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width={120} height={40}>
            <path d="M0 1.4332C0 .61497895.65465263.00138947 1.55466316.00138947c.94108421 0 1.55466316.61358948 1.55466316 1.43181053v14.1059263c0 .4910737.2046421.7364421.7364421.7364421H17.0602316c1.0639368 0 1.6775158.4910737 1.6775158 1.4318105 0 .9821369-.613579 1.4321474-1.6775158 1.4321474H1.67751579C.57286316 19.1395263 0 18.6895263 0 17.7073789V1.4332zm26.4292842 10.5716737c0 5.2775789 2.8639579 4.639021 8.0597474 4.639021 5.1957895 0 8.0597473.7203579 8.0597473-4.6390105V1.43330526c0-.81822105.6135895-1.4321579 1.5546632-1.4321579.9407368 0 1.5546632.61392632 1.5546632 1.4321579V12.2913053c0 6.5868736-4.0914737 7.3390526-11.1690737 7.3390526-7.0779474 0-11.1690737-.752179-11.1690737-7.3390526V1.43329474c0-.81822106.6135895-1.43214737 1.5546632-1.43214737.9410736 0 1.5546631.61391579 1.5546631 1.43214737V12.0048737zm49.5442421-7.21691581h-.1228631l-7.5276106 7.13509471c-.7579894.6447263-1.1114947 1.1864421-1.8003684 1.1864421-.5482316 0-1.0783053-.5194736-1.7589684-1.1864421l-7.5690105-7.17615786h-.163579V17.9531579c0 .8589474-.6135895 1.4318105-1.5546631 1.4318105-.9000106 0-1.5546632-.5728631-1.5546632-1.4318105V2.12864211C53.9218.9422 55.0165368.00111579 55.9264737.00111579c.9102842 0 1.6823158.54822105 2.7003895 1.59572632l7.9368947 7.78974736h.0407263l7.9372316-7.83081052C75.5772526.60853685 76.0488105.00111579 77.1189053.00111579c1.1296421 0 1.9639473.94108421 1.9639473 2.12752632V17.9531474c0 .8589473-.6135789 1.431821-1.5546631 1.431821-.9000106 0-1.5546632-.5728737-1.5546632-1.431821V4.78795789zm11.4553369 3.53818948l13.3373048.0376421c1.104653 0 1.677516.5318 1.677516 1.43181053 0 .9410737-.572863 1.4321474-1.677516 1.4321474H90.5381789v4.3115158c0 .4907368.2046422.7364421.7364422.7364421h13.5419679c1.06359 0 1.636453.4907263 1.636453 1.4318105 0 .9818-.572863 1.4318105-1.636453 1.4318105H89.1063789c-1.1046526 0-1.6775157-.4500105-1.6775157-1.4318105V8.32614737zm48.6445048 9.21771583c0 1.0636-.816863 1.8411052-1.88181 1.8411052-1.055716 0-1.762726-.8117263-2.782179-1.6775158L116.190242 4.62438947V17.9531579c0 .8182316-.613926 1.4318105-1.554663 1.4318105-.900347 0-1.554663-.6135895-1.554663-1.4318105V2.12864211c0-1.39108421.731305-2.12752632 1.840747-2.12752632 1.011242 0 1.600526.66628421 2.659316 1.55466316l15.383053 12.91983155V1.43327368c0-.81822105.613589-1.4321579 1.554663-1.4321579.900021 0 1.554673.61392632 1.554673 1.4321579V17.5438632zm2.167569-14.93333688v-.01413685c0-1.34223158 1.088147-2.47245263 2.458484-2.47245263 1.384842 0 2.458484 1.11607369 2.458484 2.45830527v.01414736c0 1.34223158-1.087789 2.47262106-2.458484 2.47262106-1.384495 0-2.458484-1.11625264-2.458484-2.45848421zm4.6344-.01413685v-.01414736c0-1.20094737-.932537-2.18989474-2.175916-2.18989474-1.229232 0-2.175916 1.00309474-2.175916 2.2040421v.01413685c0 1.20094736.932537 2.19006315 2.175916 2.19006315 1.229242 0 2.175916-1.00325263 2.175916-2.2042zm-3.136748-1.2998h1.130569c.550968 0 .960821.26841053.960821.79126316 0 .40968421-.240463.6639579-.57959.7628l.664127.94668421h-.579253l-.59341-.86181052h-.522674v.86181052h-.48059V1.29658947zm1.088137 1.24338948c.325 0 .508537-.16956842.508537-.40986316 0-.26841053-.183537-.40968421-.508537-.40968421h-.607537v.81954737h.607537z" fill="#000" />
            <path d="M106.330232 1.71966316c0-.94108421-.572874-1.47287369-1.677516-1.47287369H89.1060842c-1.1043263 0-1.6771789.53178948-1.6771789 1.47287369v1.42565263l17.2648737-.0345579c1.063579-.00001052 1.636453-.49107368 1.636453-1.39109473" fill="#0C9ED9" />
          </svg>
          <div className="hidden sm:block border-l border-sky-200 pl-3 ml-1">
            <h1 className="text-sm font-bold text-slate-900 leading-tight">{appName}</h1>
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          </div>

        </div>

        {authAccount && (
          <div className="flex items-center gap-4">

            {isAskOps && <div className="hidden sm:block pl-3 ml-1 mt-1">
              <button
                type="button"
                onClick={handleAgentCatalog}
                className="flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-4 py-1.5 text-sm font-medium text-blue-700 shadow-sm transition hover:bg-blue-100"
              >
                <LayoutGrid size={14} className="text-blue-600" />
                Agent Catalog
              </button>
            </div>
            }

            {!isAskOps && <div className="hidden sm:block pl-3 ml-1 mt-1">
              <button
                type="button"
                onClick={handleClick}
                className="flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-4 py-1.5 text-sm font-medium text-blue-700 shadow-sm transition hover:bg-blue-100"
              >
                <MessageCircle size={14} className="text-blue-600" />
                {isDisconnect? "Ask Disconnect" : isAskInventory? "Ask Inventory" : "Ask Ops"}
              </button>
            </div>
            }
            {activeModule !== "agent-catalog" && <StatusIndicator isActive={isAgentConnected} />}
            {userInfo && <UserCard currentUser={userInfo} roleLabels={ROLE_LABELS} pathname={pathname ?? undefined} />}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
