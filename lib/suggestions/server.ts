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

const runsLocally = (): boolean =>
  process.env["NODE_ENV"] === "development" && !process.env["VERCEL"]

export const isLocalSuggestionDevelopment = (url: URL): boolean =>
  runsLocally() && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)

/** The stored-suggestion service, or null until this deployment has all of its settings. */
const readSuggestionService = () => {
  const secret = process.env["HEALTHMAP_SUGGESTION_HASH_SECRET"]
  const key = process.env["HEALTHMAP_SUGGESTION_SERVICE_KEY"]
  const url = URL.parse(process.env["NEXT_PUBLIC_SUPABASE_URL"] ?? "")
  if (!secret || secret.length < 32 || !key || url?.protocol !== "https:") return null
  return { endpoint: new URL("/rest/v1/rpc/submit_pending_suggestion", url), key, secret }
}

export const acceptsSuggestions = (): boolean => runsLocally() || readSuggestionService() !== null

const createActor = (request: Request, secret: string): string => {
  // Vercel overwrites this header. Other deployments share a conservative bucket.
  const identity =
    process.env["VERCEL"] === "1"
      ? (request.headers.get("x-vercel-forwarded-for") ?? "unknown")
      : "local-requestor"
  return createHmac("sha256", secret)
    .update(`${new Date().toISOString().slice(0, 10)}:${identity}`)
    .digest("hex")
}

export const submitSuggestion = async (
  request: Request,
  submission: Suggestion,
): Promise<SuggestionResult | null> => {
  if (isLocalSuggestionDevelopment(new URL(request.url)))
    return saveLocalSuggestion(
      join(process.cwd(), ".local", "suggestions"),
      submission,
      createActor(request, "local-development-only"),
    )

  const service = readSuggestionService()
  if (service === null) return null
  const { endpoint, key, secret } = service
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
      p_actor: createActor(request, secret),
      p_fingerprint: suggestionFingerprint(submission),
    }),
  })
  if (!response.ok) throw new Error(`Suggestion RPC failed: ${response.status}`)
  return SuggestionResultSchema.parse(await response.json())
}
