import type { ReactNode } from "react"
import styles from "./application-masthead.module.css"
import { Icon } from "./health-map-icons"

export function ApplicationMasthead({ action }: { readonly action: ReactNode }) {
  return (
    <header className={styles["masthead"]}>
      <div className={styles["identity"]}>
        <span aria-hidden="true" className={styles["mark"]}>
          <Icon name="leaf" />
        </span>
        <div className={styles["copy"]}>
          <h1>건강식 지도</h1>
        </div>
      </div>
      <div className={styles["utilities"]}>{action}</div>
    </header>
  )
}
