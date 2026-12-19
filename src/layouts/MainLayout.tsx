import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button, Header, Modal, Notifications, Sidebar } from "@/components";
import { useAppShell, useNotifications, useProcesses } from "@/hooks/useAppStore";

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
    pendingCloseInstances,
    dismissCloseConfirmation,
    confirmAppClose,
  } = useAppShell();
  const { notifications, dismissNotification } = useNotifications();
  const { processSnapshot } = useProcesses();

  return (
    <div className={`dx-shell ${sidebarCollapsed ? "dx-shell--collapsed" : ""}`.trim()}>
      <Sidebar
        activeSection={activeSection}
        collapsed={sidebarCollapsed}
        appVersion={systemInfo?.version}
        onSelectSection={setActiveSection}
        onToggleCollapse={toggleSidebar}
      />

      <div className="dx-main-column">
        <Header
          activeSection={activeSection}
          searchQuery={searchQuery}
          backendMode={backendMode}
          databaseReady={dashboardSummary?.databaseReady ?? false}
          activeInstances={
            processSnapshot?.totalInstances ??
            dashboardSummary?.processSnapshot.totalInstances ??
            0
          }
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
        title="Procesos de Roblox activos"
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
              Cerrar procesos y salir
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
          Hay <strong>{pendingCloseInstances ?? 0}</strong> proceso(s) de Roblox en ejecución.
          ¿Deseas cerrarlos de forma ordenada o salir dejando Roblox abierto?
        </p>
      </Modal>

      <Notifications items={notifications} onDismiss={dismissNotification} />
    </div>
  );
};
