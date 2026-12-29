import { getDiscoveryPlace } from "../../../../lib/discovery/server"
import { PlaceIdSchema } from "../../../../lib/domain/contracts"
import { rejectRequest, respond, respondToFailure } from "../responses"

export const dynamic = "force-dynamic"
export async function GET(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const startedAt = performance.now()
  const id = PlaceIdSchema.safeParse((await context.params).id)
  if (!id.success) return rejectRequest()
  try {
    const detail = await getDiscoveryPlace(id.data, request.signal)
    return detail === null ? respond({ error: "not_found", retry: false }, 404) : respond(detail)
  } catch (error) {
    return respondToFailure(error, "detail", startedAt)
  }
}
