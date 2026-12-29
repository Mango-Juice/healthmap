import { createHmac } from "node:crypto"
import { join } from "node:path"
import { type Suggestion, type SuggestionResult, SuggestionResultSchema } from "./contracts"
import { saveLocalSuggestion, suggestionFingerprint } from "./local-store"

const RPC_TIMEOUT_MILLISECONDS = 5_000

// Next rewrites request.url to localhost, so compare the browser origin with Host.
export const hasSameSuggestionOrigin = (request: Request): boolean => {
  const origin = request.headers.get("origin") ?? ""
  const parsed = URL.parse(origin)
  const target = new URL(request.url)
  return (
    parsed !== null &&
    parsed.origin === origin &&
    parsed.protocol === target.protocol &&
    parsed.host === (request.headers.get("host") ?? target.host)
  )
}

export const isLocalSuggestionDevelopment = (url: URL): boolean =>
  process.env["NODE_ENV"] === "development" &&
  !process.env["VERCEL"] &&
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)

export const submitSuggestion = async (
  request: Request,
  submission: Suggestion,
): Promise<SuggestionResult | null> => {
  const local = isLocalSuggestionDevelopment(new URL(request.url))
  const secret = process.env["HEALTHMAP_SUGGESTION_HASH_SECRET"]
  // Vercel overwrites this header. Other deployments share a conservative bucket.
  const identity =
    process.env["VERCEL"] === "1"
      ? (request.headers.get("x-vercel-forwarded-for") ?? "unknown")
      : "local-requestor"
  const actor = createHmac("sha256", secret ?? "local-development-only")
    .update(`${new Date().toISOString().slice(0, 10)}:${identity}`)
    .digest("hex")
  if (local)
    return saveLocalSuggestion(join(process.cwd(), ".local", "suggestions"), submission, actor)

  const url = process.env["NEXT_PUBLIC_SUPABASE_URL"]
  const key = process.env["HEALTHMAP_SUGGESTION_SERVICE_KEY"]
  if (!secret || secret.length < 32 || !url || !key) return null
  const endpoint = new URL("/rest/v1/rpc/submit_pending_suggestion", url)
  if (endpoint.protocol !== "https:") return null
  const response = await fetch(endpoint, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(RPC_TIMEOUT_MILLISECONDS),
    headers: {
      apikey: key,
      ...(key.startsWith("sb_secret_") ? {} : { authorization: `Bearer ${key}` }),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      p_submission: submission,
      p_actor: actor,
      p_fingerprint: suggestionFingerprint(submission),
    }),
  })
  if (!response.ok) throw new Error(`Suggestion RPC failed: ${response.status}`)
  return SuggestionResultSchema.parse(await response.json())
}
