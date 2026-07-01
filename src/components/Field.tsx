import { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid min-w-0 gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-mist/55">
    <span>{label}</span>
    {children}
  </label>
);

export const inputClass =
  "h-9 w-full min-w-0 rounded-md border border-line bg-ink px-3 text-sm text-mist outline-none transition focus:border-accent";

export const Input = (props: InputHTMLAttributes<HTMLInputElement>) => <input className={inputClass} {...props} />;

export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select className={inputClass} {...props} />;
