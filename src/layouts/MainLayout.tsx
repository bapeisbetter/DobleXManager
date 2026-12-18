import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button, Header, Notifications, Sidebar } from "@/components";
import { useAppStore } from "@/hooks/useAppStore";

export const MainLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeSection,
    setActiveSection,
    searchQuery,
    setSearchQuery,
    sidebarCollapsed,
    toggleSidebar,
    backendMode,
    systemInfo,
    dashboardSummary,
    lastError,
    retryBootstrap,
    notifications,
    dismissNotification,
  } = useAppStore();

  return (
    <div className={`dx-shell ${sidebarCollapsed ? "dx-shell--collapsed" : ""}`.trim()}>
      <Sidebar
        activeSection={activeSection}
        collapsed={sidebarCollapsed}
        appVersion={systemInfo?.appVersion}
        onSelectSection={setActiveSection}
        onToggleCollapse={toggleSidebar}
      />

      <div className="dx-main-column">
        <Header
          activeSection={activeSection}
          searchQuery={searchQuery}
          backendMode={backendMode}
          databaseReady={dashboardSummary?.databaseReady ?? false}
          activeInstances={dashboardSummary?.processSnapshot.totalInstances ?? 0}
          onSearchChange={setSearchQuery}
          onNavigate={setActiveSection}
        />

        <main className="dx-workspace">
          <div className="dx-workspace-inner dx-fade-in">
            {lastError && (
              <div className="dx-error-banner" role="alert">
                <div className="dx-error-banner__content">
                  <AlertCircle size={16} color="var(--status-danger)" aria-hidden="true" />
                  <span>{lastError}</span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void retryBootstrap()}
                  leftIcon={<RefreshCw size={13} />}
                >
                  Reintentar
                </Button>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      <Notifications items={notifications} onDismiss={dismissNotification} />
    </div>
  );
};
