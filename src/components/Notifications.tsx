import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import type { NotificationItem } from "@/types/backend";
import { Button } from "./Button";

export interface NotificationsProps {
  items: NotificationItem[];
  onDismiss: (id: string) => void;
}

const ICONS: Record<NotificationItem["type"], React.ReactNode> = {
  info: <Info size={16} color="var(--accent-primary)" />,
  success: <CheckCircle2 size={16} color="var(--status-success)" />,
  warning: <AlertTriangle size={16} color="var(--status-warning)" />,
  error: <AlertCircle size={16} color="var(--status-danger)" />,
};

export const Notifications: React.FC<NotificationsProps> = ({ items, onDismiss }) => {
  if (items.length === 0) return null;

  return (
    <div className="dx-toast-viewport" aria-live="polite" aria-label="Notificaciones">
      {items.map((item) => (
        <div key={item.id} className={`dx-toast dx-toast--${item.type} dx-fade-in`}>
          <span aria-hidden="true">{ICONS[item.type]}</span>
          <div className="dx-toast__content">
            <div className="dx-toast__title">{item.title}</div>
            {item.message && <div className="dx-toast__message">{item.message}</div>}
          </div>
          <Button
            variant="ghost"
            iconOnly
            aria-label="Descartar notificación"
            onClick={() => onDismiss(item.id)}
            leftIcon={<X size={14} />}
          />
        </div>
      ))}
    </div>
  );
};
