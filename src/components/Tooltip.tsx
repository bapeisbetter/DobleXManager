import React, { useState } from "react";

export interface TooltipProps {
  content: string;
  position?: "top" | "bottom";
  children: React.ReactNode;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  position = "top",
  children,
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <span
      className="dx-tooltip-wrap"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && (
        <span
          role="tooltip"
          className={`dx-tooltip ${position === "bottom" ? "dx-tooltip--bottom" : ""}`.trim()}
        >
          {content}
        </span>
      )}
    </span>
  );
};
