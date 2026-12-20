import React, { useMemo, useState } from "react";
import { MonitorPlay, Plus, UserCheck, X } from "lucide-react";
import { Badge, Button, Input } from "@/components";
import { useAccounts } from "@/stores/AccountsStore";
import { useProcesses } from "@/stores/ProcessStore";
import { useNotifications } from "@/stores/NotificationStore";

/**
 * Floating 1-click quick-tagger for newly detected Roblox instances.
 * Strictly read-only process detection + local profile association (zero cookies/credentials).
 */
export const NewInstanceQuickTagBanner: React.FC = () => {
  const { supervisedInstances, superviseProcess } = useProcesses();
  const { accounts, lookupPublicUser, createAccount } = useAccounts();
  const { pushNotification } = useNotifications();

  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [quickUsername, setQuickUsername] = useState("");
  const [busy, setBusy] = useState(false);

  const untaggedInstances = useMemo(
    () =>
      supervisedInstances.filter(
        (inst) => !inst.accountId && !inst.accountUsername && !dismissedIds.includes(inst.instanceId),
      ),
    [supervisedInstances, dismissedIds],
  );

  const activeInstance = untaggedInstances[0];
  if (!activeInstance) {
    return null;
  }

  const dismiss = (instanceId: string) => {
    setDismissedIds((prev) => (prev.includes(instanceId) ? prev : [...prev, instanceId]));
  };

  const handleQuickAssign = async (accountId: string, username: string) => {
    setBusy(true);
    try {
      await superviseProcess({
        pid: activeInstance.pid,
        startTimeSecs: activeInstance.startTimeSecs,
        accountId,
        accountUsername: username,
      });
      dismiss(activeInstance.instanceId);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickCreateAndAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickUsername.trim().replace(/^@+/, "");
    if (!clean) return;
    setBusy(true);
    try {
      const existing = accounts.find(
        (a) => a.username.trim().toLowerCase() === clean.toLowerCase(),
      );
      let target = existing;
      if (!target) {
        let resolvedUsername = clean;
        let displayName: string | null = null;
        let robloxUserId: number | null = null;
        let avatarUrl: string | null = null;
        try {
          const pub = await lookupPublicUser(clean);
          resolvedUsername = pub.username || clean;
          displayName = pub.displayName || null;
          robloxUserId = pub.userId || null;
          avatarUrl = pub.avatarUrl || null;
        } catch {
          // Offline fallback: save local profile with username only
        }
        target = await createAccount({
          username: resolvedUsername,
          displayName,
          robloxUserId,
          avatarUrl,
        });
      }
      await superviseProcess({
        pid: activeInstance.pid,
        startTimeSecs: activeInstance.startTimeSecs,
        accountId: target.id,
        accountUsername: target.username,
      });
      setQuickUsername("");
      dismiss(activeInstance.instanceId);
    } catch (err) {
      pushNotification(
        "error",
        "No se pudo asociar la instancia",
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      role="region"
      aria-label="Nueva instancia Roblox detectada"
      style={{
        position: "fixed",
        right: "20px",
        bottom: "20px",
        zIndex: 60,
        width: "390px",
        maxWidth: "calc(100vw - 32px)",
        background: "var(--surface-elevated, #151421)",
        border: "1px solid var(--accent-border, rgba(139, 53, 232, 0.45))",
        borderRadius: "14px",
        boxShadow: "0 16px 40px rgba(0, 0, 0, 0.45)",
        padding: "14px 16px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <MonitorPlay size={18} style={{ color: "var(--accent, #8b35e8)" }} />
          <div>
            <div style={{ fontWeight: 600, fontSize: "13px" }}>
              Nueva instancia Roblox detectada
            </div>
            <div style={{ fontSize: "11px", opacity: 0.78 }}>
              PID {activeInstance.pid}
              {activeInstance.windowTitle ? ` · ${activeInstance.windowTitle}` : ""}
              {untaggedInstances.length > 1 ? ` (+${untaggedInstances.length - 1} más)` : ""}
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Ignorar aviso de instancia"
          onClick={() => dismiss(activeInstance.instanceId)}
          style={{
            background: "transparent",
            border: "none",
            color: "inherit",
            opacity: 0.7,
            cursor: "pointer",
            padding: "2px",
          }}
        >
          <X size={15} />
        </button>
      </div>

      {accounts.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {accounts.slice(0, 6).map((acc) => (
            <Button
              key={acc.id}
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void handleQuickAssign(acc.id, acc.username)}
            >
              <UserCheck size={12} /> @{acc.username}
            </Button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => void handleQuickCreateAndAssign(e)}
        style={{ display: "flex", gap: "6px", alignItems: "center" }}
      >
        <div style={{ flex: 1 }}>
          <Input
            placeholder="O escribe @username para asociar..."
            value={quickUsername}
            onChange={(e) => setQuickUsername(e.target.value)}
            disabled={busy}
          />
        </div>
        <Button type="submit" variant="primary" size="sm" disabled={busy || !quickUsername.trim()}>
          <Plus size={13} /> Asociar
        </Button>
      </form>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11px", opacity: 0.72 }}>
        <Badge variant="neutral">Solo etiqueta local · Sin cookies</Badge>
        <button
          type="button"
          onClick={() => dismiss(activeInstance.instanceId)}
          style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", textDecoration: "underline", fontSize: "11px" }}
        >
          Ignorar
        </button>
      </div>
    </aside>
  );
};
