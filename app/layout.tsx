import type { Metadata } from "next"
import type { ReactNode } from "react"

import { getSiteUrl } from "../lib/site-url"
import { AnalyticsBootstrap } from "./analytics-bootstrap"
import { parsePlaywrightPublicEnvironment } from "./public-environment"

import "./globals.css"

const siteUrl = getSiteUrl()
const { analytics } = parsePlaywrightPublicEnvironment({
  NEXT_PUBLIC_PLAYWRIGHT_TEST: process.env["NEXT_PUBLIC_PLAYWRIGHT_TEST"],
  NEXT_PUBLIC_POSTHOG_HOST: process.env["NEXT_PUBLIC_POSTHOG_HOST"],
  NEXT_PUBLIC_POSTHOG_KEY: process.env["NEXT_PUBLIC_POSTHOG_KEY"],
  NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK: process.env["NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK"],
})

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: "건강식 지도",
  description: "잘 먹고 싶은 날, 가까운 한 끼부터. 메뉴와 재료로 먹을 곳을 찾아보세요.",
  openGraph: {
    title: "건강식 지도",
    description: "잘 먹고 싶은 날, 가까운 한 끼부터. 메뉴와 재료로 먹을 곳을 찾아보세요.",
    siteName: "건강식 지도",
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "건강식 지도",
    description: "잘 먹고 싶은 날, 가까운 한 끼부터.",
  },
  ...(siteUrl === null ? {} : { metadataBase: new URL(siteUrl) }),
}

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <AnalyticsBootstrap endpoint={analytics} />
        {children}
      </body>
    </html>
  )
}
