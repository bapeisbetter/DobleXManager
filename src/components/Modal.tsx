import React, { useEffect, useId } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({ open, title, onClose, children, footer }) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="dx-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dx-modal dx-fade-in">
        <div className="dx-modal__header">
          <h3 id={titleId} className="dx-modal__title">
            {title}
          </h3>
          <Button
            variant="ghost"
            iconOnly
            aria-label="Cerrar ventana"
            onClick={onClose}
            leftIcon={<X size={16} />}
          />
        </div>
        <div className="dx-modal__body">{children}</div>
        {footer && <div className="dx-modal__footer">{footer}</div>}
      </div>
    </div>
  );
};
