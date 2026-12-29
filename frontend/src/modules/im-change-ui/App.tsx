import { useState, useEffect, Suspense, lazy } from "react";

type ModuleTab = "incident" | "change";
type Theme = "light-lumen" | "dark-lumen";

const IncidentUI = lazy(() => import("./components/IncidentUI"));
const ChangeRequestUI = lazy(() => import("./components/ChangeRequestUI"));

function App() {
  const [activeTab, setActiveTab] = useState<ModuleTab>("incident");
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("app-theme");
    return (saved as Theme) || "light-lumen";
  });

  useEffect(() => {
    localStorage.setItem("app-theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "light-lumen" ? "dark-lumen" : "light-lumen"));
  };

  return (
    <div className="portal-shell im-change-ui-scope" data-theme={theme}>
      <header className="portal-header">
        <div>
          <p className="eyebrow">Unified Operations Workspace</p>
          <h1>Operations Automation Portal</h1>
          <p className="portal-subtitle">
            Switch between incident workflow recommendations and change request MOP generation.
          </p>
        </div>

        <div className="header-controls">
          <nav className="module-tabs" aria-label="Operations modules">
            <button
              type="button"
              className={activeTab === "incident" ? "tab-button active" : "tab-button"}
              onClick={() => setActiveTab("incident")}
            >
              Incident Management
            </button>
            <button
              type="button"
              className={activeTab === "change" ? "tab-button active" : "tab-button"}
              onClick={() => setActiveTab("change")}
            >
              Change Request Assistant
            </button>
          </nav>

          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            title={`Switch to ${theme === "light-lumen" ? "dark" : "light"} mode`}
            aria-label={`Toggle theme (currently ${theme === "light-lumen" ? "light" : "dark"})`}
          >
            {theme === "light-lumen" ? "🌙" : "☀️"}
          </button>
        </div>
      </header>

      <div className="module-content">
        <Suspense fallback={<div className="input-panel">Loading module...</div>}>
          {activeTab === "incident" ? <IncidentUI /> : <ChangeRequestUI />}
        </Suspense>
      </div>
    </div>
  );
}

export default App;
