import type { ButtonHTMLAttributes, ReactNode } from "react"
import feedbackStyles from "./health-map-feedback.module.css"
import { Icon } from "./health-map-icons"
import styles from "./health-map-primitives.module.css"

type ActionButtonProperties = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  readonly children: ReactNode
  readonly loading?: boolean
  readonly leadingIcon?: ReactNode
  readonly variant: "primary" | "secondary"
}

export function ActionButton({
  children,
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
      className={`${styles["actionButton"]} ${styles[variant]}`}
      disabled={disabled || loading}
      type={type}
    >
      <span className={styles["buttonContent"]}>
        {loading ? <Icon name="loader" className={styles["spinner"]} /> : leadingIcon}
        <span>{children}</span>
      </span>
    </button>
  )
}

type StatusAlertProperties = {
  readonly description: ReactNode
  readonly title: string
  readonly tone: "info" | "error"
}

export function StatusAlert({ description, title, tone }: StatusAlertProperties) {
  return (
    <div
      className={`${feedbackStyles["alert"]} ${feedbackStyles[tone]}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {tone === "error" ? (
        <Icon name="alert-triangle" className={feedbackStyles["alertIcon"]} />
      ) : (
        <Icon name="map-pin" className={feedbackStyles["alertIcon"]} />
      )}
      <div className={feedbackStyles["alertCopy"]}>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
    </div>
  )
}
