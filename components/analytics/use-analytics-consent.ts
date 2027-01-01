"use client"

import { useEffect, useState } from "react"
import { getProductAnalyticsConsent, setProductAnalyticsOptOut } from "../../lib/analytics/browser"

export function useAnalyticsConsent(onOptIn: () => void) {
  const [consent, setConsent] = useState<ReturnType<typeof getProductAnalyticsConsent>>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    setConsent(getProductAnalyticsConsent())
    setReady(true)
  }, [])

  const save = (optedOut: boolean): boolean => {
    let completed = true
    try {
      setProductAnalyticsOptOut(optedOut)
    } catch {
      // Analytics could not start, although the choice itself may have been stored.
      completed = false
    }
    // Blocked storage keeps the previous choice, so read it back before reporting success.
    const saved = getProductAnalyticsConsent()
    const succeeded = completed && saved === (optedOut ? "denied" : "granted")
    setConsent(saved)
    setError(!succeeded)
    if (saved === "granted" && succeeded) onOptIn()
    return succeeded
  }

  return { consent, unanswered: ready && consent === null, ready, error, save }
}
