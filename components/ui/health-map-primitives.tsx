import type { ButtonHTMLAttributes, ReactNode } from "react"
import feedbackStyles from "./health-map-feedback.module.css"
import { AlertTriangleIcon, LoaderIcon, MapPinIcon } from "./health-map-icons"
import styles from "./health-map-primitives.module.css"

type ActionButtonProperties = ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly children: ReactNode
  readonly loading?: boolean
  readonly leadingIcon?: ReactNode
  readonly variant: "primary" | "secondary" | "quiet" | "danger"
}

export function ActionButton({
  children,
  className,
  disabled = false,
  leadingIcon,
  loading = false,
  type = "button",
  variant,
  ...buttonProperties
}: ActionButtonProperties) {
  return (
    <button
      {...buttonProperties}
      aria-busy={loading || undefined}
      className={[styles["actionButton"], styles[variant], className].filter(Boolean).join(" ")}
      disabled={disabled || loading}
      type={type}
    >
      <span className={styles["buttonContent"]}>
        {loading ? <LoaderIcon className={styles["spinner"]} /> : leadingIcon}
        <span>{children}</span>
      </span>
    </button>
  )
}

type StatusAlertProperties = {
  readonly action?: ReactNode
  readonly description: ReactNode
  readonly title: string
  readonly tone: "info" | "error"
}

export function StatusAlert({ action, description, title, tone }: StatusAlertProperties) {
  return (
    <div
      className={[feedbackStyles["alert"], feedbackStyles[tone]].join(" ")}
      role={tone === "error" ? "alert" : "status"}
    >
      {tone === "error" ? (
        <AlertTriangleIcon className={feedbackStyles["alertIcon"]} />
      ) : (
        <MapPinIcon className={feedbackStyles["alertIcon"]} />
      )}
      <div className={feedbackStyles["alertCopy"]}>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      {action}
    </div>
  )
}
