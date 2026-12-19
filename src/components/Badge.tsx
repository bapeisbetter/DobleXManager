import React from "react";

export type BadgeVariant = "neutral" | "accent" | "info" | "success" | "warning" | "danger";

export interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = "neutral",
  dot = false,
  className = "",
}) => {
  return (
    <span className={`dx-badge dx-badge--${variant} ${className}`.trim()}>
      {dot && <span className="dx-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
};
