import { SuggestionSchema } from "../../../lib/suggestions/contracts"
import { hasSameSuggestionOrigin, submitSuggestion } from "../../../lib/suggestions/server"

const MAX_BODY_BYTES = 16_384
const RESULT_STATUS = { queued: 200, duplicate: 200, limited: 429, conflict: 409 } as const

const reply = (status: number, state: string) =>
  Response.json({ state }, { status, headers: { "cache-control": "no-store" } })

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export async function POST(request: Request) {
  if (!hasSameSuggestionOrigin(request)) return reply(403, "forbidden")
  if (request.headers.get("content-type") !== "application/json") return reply(415, "invalid")
  if (request.body === null) return reply(400, "invalid")
  try {
    const chunks: Uint8Array[] = []
    let size = 0
    for await (const chunk of request.body) {
      size += chunk.byteLength
      if (size > MAX_BODY_BYTES) return reply(413, "invalid")
      chunks.push(chunk)
    }
    const suggestion = SuggestionSchema.safeParse(parseJson(Buffer.concat(chunks).toString("utf8")))
    if (!suggestion.success) return reply(400, "invalid")
    const result = await submitSuggestion(request, suggestion.data)
    return result === null ? reply(503, "unavailable") : reply(RESULT_STATUS[result], result)
  } catch {
    return reply(503, "unavailable")
  }
}
