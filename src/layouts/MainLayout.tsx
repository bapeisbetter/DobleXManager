import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button, Header, Modal, Notifications, Sidebar } from "@/components";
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
    pendingCloseInstances,
    dismissCloseConfirmation,
    confirmAppClose,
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

      <Modal
        open={pendingCloseInstances !== null}
        title="Instancias de Roblox activas"
        onClose={dismissCloseConfirmation}
        footer={
          <>
            <Button variant="ghost" onClick={dismissCloseConfirmation}>
              Cancelar
            </Button>
            <Button variant="secondary" onClick={() => void confirmAppClose(false)}>
              Cerrar solo Doble X
            </Button>
            <Button variant="danger" onClick={() => void confirmAppClose(true)}>
              Cerrar instancias y salir
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Hay <strong>{pendingCloseInstances ?? 0}</strong> instancia(s) de Roblox en ejecución.
          ¿Deseas cerrar también las ventanas de Roblox o salir dejando las instancias abiertas?
        </p>
      </Modal>

      <Notifications items={notifications} onDismiss={dismissNotification} />
    </div>
  );
};
