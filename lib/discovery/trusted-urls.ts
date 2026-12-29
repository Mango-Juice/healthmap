import { z } from "zod"

const isCleanUrl = (url: URL | null): url is URL =>
  url !== null && url.username === "" && url.password === "" && url.port === "" && url.hash === ""

const httpsUrl = (accepts: (url: URL, value: string) => boolean) =>
  z.url({ protocol: /^https$/ }).refine((value) => {
    const url = URL.parse(value)
    return isCleanUrl(url) && accepts(url, value)
  })

const isPlain = (value: string): boolean => !/[\s\\#]/u.test(value)
const isMediaSource = ({ hostname }: URL): boolean =>
  /^(?:(?:www\.)?(?:salady\.com|slowcali\.co\.kr)|pokeallday\.co\.kr|prepperskorea\.com)$/u.test(
    hostname,
  )

export const MediaSourceUrlSchema = httpsUrl((url, value) => isPlain(value) && isMediaSource(url))

export const MediaUrlSchema = httpsUrl(
  (url, value) =>
    isPlain(value) &&
    /\.(?:avif|gif|jpe?g|png|webp)$/iu.test(url.pathname) &&
    (isMediaSource(url) ||
      (url.hostname === "prod-image-preppers.supp.fitness" && url.pathname.startsWith("/hq/"))),
)

export const SubwayStoreUrlSchema = httpsUrl(({ hostname, pathname, search, searchParams }) => {
  if (!/^(?:www[.])?subway[.]co[.]kr$/u.test(hostname)) return false
  if (pathname === "/storeSearch") return search === ""
  return (
    pathname === "/storeDetail" &&
    searchParams.size === 1 &&
    /^\d+$/u.test(searchParams.get("franchiseNo") ?? "")
  )
})
