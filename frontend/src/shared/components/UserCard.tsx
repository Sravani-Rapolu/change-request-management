import React from "react";
import { ROLE_LABELS, UserRole } from "@disconnect/types";

type UserCardProps = {
  currentUser: {
    avatar?: string;
    name: string;
    role: string;
    selectedRole?: string;
    orderingSystem?: string;
    networkEcosystem?: string;
  };
  roleLabels: Record<string, string>;
  pathname?: string;
};

const UserCard: React.FC<UserCardProps> = ({ currentUser, roleLabels, pathname }) => {
  const showDetails = pathname !== "/home";
  const getRoleLabel = (role: string) => ROLE_LABELS[role as UserRole] || role;

  const detailParts: string[] = [roleLabels[currentUser.role] || currentUser.role];
  if (showDetails && currentUser.selectedRole && pathname === "/disconnect") {
    detailParts.push(getRoleLabel(currentUser.selectedRole));
  }
  const selectedSystem = currentUser.orderingSystem ?? currentUser.networkEcosystem;
  if (showDetails && selectedSystem && pathname === "/disconnect") {
    detailParts.push(selectedSystem);
  }

  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-600">
        {currentUser.avatar || currentUser.name.split(" ").map((n: string) => n[0]).join("").toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-900 truncate">
          {currentUser.name}
        </p>
        <p className="text-xs text-slate-500">
          {detailParts.join(" | ")}
        </p>
      </div>
    </div>
  );
};

export default UserCard;