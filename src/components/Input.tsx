import React, { useId } from "react";
import { X } from "lucide-react";

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  clearable?: boolean;
  clearLabel?: string;
  onClear?: () => void;
}

export const Input: React.FC<InputProps> = ({
  label,
  hint,
  error,
  leftIcon,
  clearable = false,
  clearLabel = "Limpiar campo",
  onClear,
  value,
  id,
  className = "",
  ...rest
}) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const showClear = clearable && typeof value === "string" && value.length > 0 && !!onClear;

  return (
    <div className={`dx-field ${className}`.trim()}>
      {label && (
        <label className="dx-field__label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <div className={`dx-input-wrap ${error ? "dx-input-wrap--error" : ""}`.trim()}>
        {leftIcon && (
          <span className="dx-input-wrap__icon" aria-hidden="true">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          value={value}
          className={`dx-input ${leftIcon ? "dx-input--with-icon" : ""}`.trim()}
          {...rest}
        />
        {showClear && (
          <button
            type="button"
            className="dx-input-wrap__clear"
            onClick={onClear}
            aria-label={clearLabel}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {error ? (
        <span className="dx-field__error" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="dx-field__hint">{hint}</span>
      )}
    </div>
  );
};
