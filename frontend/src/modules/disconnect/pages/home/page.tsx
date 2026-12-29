"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  Layers3,
  Network,
  Package,
  ShoppingCart,
  Truck,
} from "lucide-react";
import type { UserRole } from "@disconnect/types";
import { NavigationOptimizer } from "@disconnect/utils/navigationOptimizer";
import { StorageUtils } from "@disconnect/utils/storageUtils";
import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";
import styles from "./DisconnectHome.module.css";

const orderingSystems = ["SDP", "SWIFT", "EON", "PIPELINE", "CPO"] as const;
type OrderingSystem = (typeof orderingSystems)[number];

const roles: {
  id: UserRole;
  icon: typeof BriefcaseBusiness;
  color: string;
  title: string;
  description: string;
  tags: string[];
}[] = [
  {
    id: "order-entry",
    icon: ShoppingCart,
    color: "#f08c2b",
    title: "Order Entry",
    description: "OE AI Assistant for AI powered validation and accurate order entry across SDP, SWIFT, PIPELINE, EON, and CPO.",
    tags: ["Real-time Validation", "Human In The Loop", "Intelligent Routing", "Cross-System Integration"],
  },
  {
    id: "design",
    icon: Layers3,
    color: "#1f3a56",
    title: "Design",
    description: "Technical validation, circuit analysis, utilization checks, and dependency mapping.",
    tags: ["Design Queue", "Utilization Check", "Dependency Validation"],
  },
  {
    id: "asr",
    icon: Package,
    color: "#0891b2",
    title: "ASR",
    description: "Vendor disconnect orders, timeline management, and circuit termination.",
    tags: ["ASR Auto-Population", "Timeline SLAs", "Termination Verify"],
  },
  {
    id: "ip",
    icon: Network,
    color: "#111827",
    title: "IP",
    description: "Layer 2/3 service disconnections, traffic monitoring, and configuration removals.",
    tags: ["Traffic Monitoring", "L2 Config Removal", "L3 Policy Updates"],
  },
  {
    id: "transport",
    icon: Truck,
    color: "#6b7280",
    title: "Transport",
    description: "Soft/hard disconnect workflows, circuit configuration, and hybrid cases.",
    tags: ["Disconnect Orchestration", "Hybrid Handling", "Config Validation"],
  },
];

const networkByOrderingSystem: Record<OrderingSystem, string> = {
  SDP: "GREEN",
  SWIFT: "RED",
  EON: "BLUE",
  PIPELINE: "ORANGE",
  CPO: "CPO",
};

function isUserRole(value: string | null): value is UserRole {
  return roles.some((role) => role.id === value);
}

function isOrderingSystem(value: string | null): value is OrderingSystem {
  return orderingSystems.some((system) => system === value);
}

export default function DisconnectHomePage() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [selectedOrderingSystem, setSelectedOrderingSystem] = useState<OrderingSystem | "">("");
  const [isUnauthorized, setIsUnauthorized] = useState(false);
  const [isContinuing, setIsContinuing] = useState(false);

  useEffect(() => {
    const unauthorized = new URLSearchParams(window.location.search).get("unauthorized") === "true";
    setIsUnauthorized(unauthorized);

    if (unauthorized) {
      setSelectedRole(null);
      setSelectedOrderingSystem("");
      StorageUtils.safeRemoveSessionItem("selectedRole");
      StorageUtils.safeRemoveSessionItem("selectedOrderingSystem");
      StorageUtils.safeRemoveSessionItem("selectedNetwork");
      return;
    }

    const storedRole = StorageUtils.safeGetSessionItem("selectedRole");
    const storedSystem = StorageUtils.safeGetSessionItem("selectedOrderingSystem");
    const storedNetwork = StorageUtils.safeGetSessionItem("selectedNetwork")?.trim().toUpperCase();
    const isLegacyAskOpsDefault = !isOrderingSystem(storedSystem)
      && storedRole?.trim().toLowerCase() === "order-entry"
      && storedNetwork === "GREEN";
    if (isUserRole(storedRole) && !isLegacyAskOpsDefault) setSelectedRole(storedRole);
    if (isOrderingSystem(storedSystem)) {
      setSelectedOrderingSystem(storedSystem);
      StorageUtils.safeSetSessionItem("selectedNetwork", networkByOrderingSystem[storedSystem]);
    }
  }, []);

  const chooseRole = useCallback((role: UserRole) => {
    setSelectedRole(role);
    StorageUtils.safeSetSessionItem("selectedRole", role);
  }, []);

  const chooseOrderingSystem = useCallback((system: OrderingSystem) => {
    setSelectedOrderingSystem(system);
    StorageUtils.safeSetSessionItem("selectedOrderingSystem", system);
    StorageUtils.safeSetSessionItem("selectedNetwork", networkByOrderingSystem[system]);
  }, []);

  const canContinue = selectedRole === "order-entry" && selectedOrderingSystem !== "" && !isContinuing;

  const openDashboard = useCallback(async () => {
    if (selectedRole !== "order-entry" || !selectedOrderingSystem || isContinuing) return;

    setIsContinuing(true);
    try {
      await NavigationOptimizer.batchStorageOperations([
        () => StorageUtils.safeSetSessionItem("selectedRole", "order-entry"),
        () => StorageUtils.safeSetSessionItem("selectedOrderingSystem", selectedOrderingSystem),
        () => StorageUtils.safeSetSessionItem("selectedNetwork", networkByOrderingSystem[selectedOrderingSystem]),
      ]);
      await NavigationOptimizer.smoothNavigate(router, "/disconnect");
    } catch {
      setIsContinuing(false);
    }
  }, [isContinuing, router, selectedOrderingSystem, selectedRole]);

  return (
    <>
      <Header />
      <div className={styles.page}>
        <Breadcrumbs />
        <main className={styles.home}>
        {isContinuing && (
          <div className={styles.overlay} role="status" aria-label="Opening dashboard">
            <div className={styles.spinner} />
          </div>
        )}

        <header className={styles.hero}>
          <div className={styles.badge}>AI-Powered Platform</div>
          <h1 className={styles.title}>Enterprise Disconnect</h1>
          <p className={styles.subtitle}>Select your team role to get started</p>
        </header>

        {isUnauthorized && (
          <div className={styles.alert} role="alert">
            <span className={styles.alertIcon} aria-hidden="true">!</span>
            You tried to access an unauthorized page. Please select the correct role and ordering system.
          </div>
        )}

        <section className={styles.roles} aria-label="Team roles">
          {roles.map(({ id, icon: Icon, color, title, description, tags }) => {
            const isSelected = id === selectedRole;
            return (
              <button
                key={id}
                type="button"
                aria-label={title}
                aria-pressed={isSelected}
                onClick={() => chooseRole(id)}
                className={`${styles.role} ${isSelected ? styles.roleSelected : ""}`}
              >
                <span className={styles.roleIcon} style={{ backgroundColor: color }}>
                  <Icon className={styles.roleGlyph} aria-hidden="true" />
                </span>
                <span className={styles.roleBody}>
                  <span className={styles.roleHeader}>
                    <span className={styles.roleTitle}>{title}</span>
                    {isSelected && <span className={styles.roleCheck}><Check aria-hidden="true" /></span>}
                  </span>
                  <span className={styles.roleDescription}>{description}</span>
                  <span className={styles.tags}>
                    {tags.map((tag) => <span className={styles.tag} key={tag}>{tag}</span>)}
                  </span>
                </span>
              </button>
            );
          })}
        </section>

        {selectedRole && (
          <section className={styles.action} aria-labelledby="ordering-system-label">
            <div className={styles.actionLeft}>
              <span className={styles.actionLabel} id="ordering-system-label">Ordering System</span>
              <div className={styles.systemGroup} role="group" aria-label="Ordering system">
                {orderingSystems.map((system) => (
                  <button
                    key={system}
                    type="button"
                    aria-pressed={selectedOrderingSystem === system}
                    className={`${styles.systemButton} ${selectedOrderingSystem === system ? styles.systemSelected : ""}`}
                    onClick={() => chooseOrderingSystem(system)}
                  >
                    {system}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className={styles.continueButton}
              onClick={openDashboard}
              disabled={!canContinue}
            >
              {isContinuing ? "Loading..." : "Open Dashboard"}
              {!isContinuing && <ArrowRight className={styles.continueIcon} aria-hidden="true" />}
            </button>
          </section>
        )}
        </main>
      </div>
    </>
  );
}