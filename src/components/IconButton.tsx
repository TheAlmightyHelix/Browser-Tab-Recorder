import { ButtonHTMLAttributes, ReactNode } from "react";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  children: ReactNode;
}

export const IconButton = ({ label, active = false, children, className = "", ...props }: IconButtonProps) => (
  <button
    aria-label={label}
    title={label}
    className={`grid h-9 w-9 place-items-center rounded-md border border-line text-sm transition ${
      active ? "bg-accent text-white" : "bg-rail text-mist hover:border-mist/40 hover:bg-line"
    } disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
    {...props}
  >
    {children}
  </button>
);
