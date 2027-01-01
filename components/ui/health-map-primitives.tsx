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
  onClick,
  type = "button",
  variant,
  ...buttonProperties
}: ActionButtonProperties) {
  return (
    <button
      {...buttonProperties}
      aria-busy={loading || undefined}
      // Not "disabled", which would drop keyboard focus while the action runs.
      aria-disabled={loading || undefined}
      className={`${styles["actionButton"]} ${styles[variant]}`}
      disabled={disabled}
      onClick={loading ? (event) => event.preventDefault() : onClick}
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
  readonly tone: "success" | "error"
}

export function StatusAlert({ description, title, tone }: StatusAlertProperties) {
  return (
    <div
      className={`${feedbackStyles["alert"]} ${feedbackStyles[tone]}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon
        name={tone === "error" ? "alert-triangle" : "circle-check"}
        className={feedbackStyles["alertIcon"]}
      />
      <div className={feedbackStyles["alertCopy"]}>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
    </div>
  )
}
