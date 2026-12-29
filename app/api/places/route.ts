import { parseDiscoveryQuery } from "../../../lib/discovery/query-contract"
import { queryDiscovery } from "../../../lib/discovery/server"
import { rejectRequest, respond, respondToFailure } from "./responses"

export const dynamic = "force-dynamic"
export async function GET(request: Request) {
  const startedAt = performance.now()
  const query = parseDiscoveryQuery(new URL(request.url).searchParams)
  if (!query.success) return rejectRequest()
  try {
    return respond(await queryDiscovery(query.data, request.signal))
  } catch (error) {
    return respondToFailure(error, query.data.mode, startedAt)
  }
}
