import { ButtonHTMLAttributes, ReactNode } from "react";
import { LucideIcon } from "lucide-react";

export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");

/* ---------- Surfaces ---------- */

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-3xl border border-line bg-surface", className)}>{children}</div>;
}

export function CardHeader({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
          {Icon && <Icon className="size-4 text-muted" />}
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/* ---------- Buttons ---------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg hover:brightness-95 font-semibold",
  secondary: "bg-surface-2 text-fg border border-line hover:bg-surface-3",
  ghost: "text-muted hover:text-fg hover:bg-surface-2",
  danger: "bg-red-500/10 text-red-300 border border-red-500/20 hover:bg-red-500/20",
};

export const buttonClass = (variant: ButtonVariant = "secondary", size: "sm" | "md" = "md") =>
  cx(
    "inline-flex items-center justify-center gap-1.5 rounded-full whitespace-nowrap transition disabled:pointer-events-none disabled:opacity-50",
    size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm",
    BUTTON_STYLES[variant]
  );

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  icon?: LucideIcon;
}) {
  return (
    <button className={cx(buttonClass(variant, size), className)} {...props}>
      {Icon && <Icon className={size === "sm" ? "size-3.5" : "size-4"} />}
      {children}
    </button>
  );
}

export const iconButtonClass = (active?: boolean) =>
  cx(
    "inline-flex size-10 shrink-0 items-center justify-center rounded-full transition",
    active ? "bg-fg text-canvas" : "bg-surface-2 text-muted hover:bg-surface-3 hover:text-fg"
  );

export function IconButton({
  icon: Icon,
  label,
  active,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; active?: boolean }) {
  return (
    <button aria-label={label} title={label} className={cx(iconButtonClass(active), className)} {...props}>
      <Icon className="size-4" />
    </button>
  );
}

/* ---------- Form controls ---------- */

export const inputClass =
  "h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-subtle outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/15";

export const textareaClass =
  "w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-fg placeholder:text-subtle outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/15";

export function FieldLabel({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5 text-xs font-medium text-muted", className)}>
      {label}
      {children}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-muted select-none">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-6 w-10 rounded-full transition",
          checked ? "bg-accent/25" : "bg-surface-3"
        )}
      >
        <span
          className={cx(
            "absolute top-1 size-4 rounded-full transition-all",
            checked ? "left-5 bg-accent" : "left-1 bg-subtle"
          )}
        />
      </button>
    </label>
  );
}

/* ---------- Data display ---------- */

export type Tone = "neutral" | "blue" | "amber" | "purple" | "green" | "red" | "lime";

const TONES: Record<Tone, string> = {
  neutral: "bg-white/5 text-muted",
  blue: "bg-sky-400/10 text-sky-300",
  amber: "bg-amber-400/10 text-amber-300",
  purple: "bg-violet-400/10 text-violet-300",
  green: "bg-emerald-400/10 text-emerald-300",
  red: "bg-red-400/10 text-red-300",
  lime: "bg-accent/15 text-accent",
};

export function Tag({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium",
        TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/** Small dark pill for metadata (location, salary, ...). */
export function Chip({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-surface-3/70 px-2 py-0.5 text-[11px] text-muted">
      {Icon && <Icon className="size-3 shrink-0" />}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function ProgressBar({ value, tone = "amber" }: { value: number; tone?: "amber" | "lime" | "red" | "blue" }) {
  const color = { amber: "bg-amber-400", lime: "bg-accent", red: "bg-red-400", blue: "bg-sky-400" }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <div className={cx("h-full rounded-full transition-all", color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Callout({
  icon: Icon,
  title,
  children,
  tone = "amber",
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  tone?: "amber" | "red";
}) {
  const styles =
    tone === "red"
      ? "border-red-400/20 bg-red-400/10 text-red-200"
      : "border-amber-400/20 bg-amber-400/10 text-amber-200";
  return (
    <div className={cx("flex gap-3 rounded-2xl border px-4 py-3", styles)}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="text-sm">
        <p className="font-medium">{title}</p>
        {children && <div className="mt-0.5 text-xs opacity-80">{children}</div>}
      </div>
    </div>
  );
}

/** Label/value pair, like the "Client / Destination" grid in the detail panel. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-subtle">{label}</p>
      <div className="mt-0.5 truncate text-sm font-medium text-fg">{children}</div>
    </div>
  );
}
