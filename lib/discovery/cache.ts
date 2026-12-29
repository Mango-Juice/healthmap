import { createHash } from "node:crypto"
import { unstable_cache } from "next/cache"
import type { z } from "zod"
import { normalizeDiscoveryQuery } from "../domain/discovery"
import {
  DiscoveryDetailEnvelopeSchema,
  DiscoveryQueryEnvelopeSchemas,
  DiscoveryReadError,
  type DiscoveryReadErrorKind,
  type DiscoveryReader,
  type DiscoveryRpcClient,
  type DiscoveryState,
  DiscoveryStateSchema,
} from "./contracts"
import type { DiscoveryQuery } from "./query-contract"

const MAXIMUM_STATE_AGE_MILLISECONDS = 60_000
// The browser keeps its own 10 second budget across the request and one retry.
const TOTAL_TIMEOUT_MILLISECONDS = 6_500

export interface MonotonicClock {
  now(): number
}

export interface DiscoveryResultCache {
  read(key: string, load: () => Promise<unknown>): Promise<unknown>
}

type StateEntry = { readonly deadline: number; readonly state: DiscoveryState }
type QueryEnvelope = z.infer<
  (typeof DiscoveryQueryEnvelopeSchemas)[keyof typeof DiscoveryQueryEnvelopeSchemas]
>
type Start = { readonly entry: StateEntry; readonly envelope?: QueryEnvelope }
type Envelope = DiscoveryState & { readonly data: { readonly catalogVersion: string } | null }

const nextDiscoveryResultCache: DiscoveryResultCache = {
  read: (key, load) => unstable_cache(load, ["discovery-safe-envelope", key], { revalidate: 60 })(),
}

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex")

export const getDiscoveryProviderIdentity = (url: string, key: string): string =>
  sha256(`${new URL(url).href}\n${key}`)

const hasKind = (error: unknown, ...kinds: readonly DiscoveryReadErrorKind[]): boolean =>
  error instanceof DiscoveryReadError && kinds.includes(error.kind)

const parseResponse = <Value>(schema: z.ZodType<Value>, value: unknown): Value => {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new DiscoveryReadError("invalid_response")
  return parsed.data
}

const parseEnvelope = <Value extends Envelope>(
  schema: z.ZodType<Value>,
  value: unknown,
  expected?: DiscoveryState,
): Value => {
  const envelope = parseResponse(schema, value)
  const { data, evaluatedAt, nextBoundary, releaseId } = envelope
  if (
    expected !== undefined &&
    (releaseId !== expected.releaseId ||
      envelope.eligibleEpoch !== expected.eligibleEpoch ||
      nextBoundary !== expected.nextBoundary)
  )
    throw new DiscoveryReadError("stale_state")
  if (
    (nextBoundary !== null && Date.parse(evaluatedAt) >= Date.parse(nextBoundary)) ||
    (data !== null && data.catalogVersion !== (releaseId ?? "empty"))
  )
    throw new DiscoveryReadError("invalid_response")
  return envelope
}

const stateDuration = ({ evaluatedAt, nextBoundary }: DiscoveryState): number =>
  nextBoundary === null
    ? MAXIMUM_STATE_AGE_MILLISECONDS
    : Math.min(MAXIMUM_STATE_AGE_MILLISECONDS, Date.parse(nextBoundary) - Date.parse(evaluatedAt))

export const createCachedDiscoveryReader = (
  client: DiscoveryRpcClient,
  providerIdentity: string,
  {
    cache = nextDiscoveryResultCache,
    clock = performance,
  }: { readonly cache?: DiscoveryResultCache; readonly clock?: MonotonicClock } = {},
): DiscoveryReader => {
  let stateEntry: StateEntry | undefined
  let refreshPromise: Promise<StateEntry> | undefined
  let initialQuery: { readonly key: string; readonly promise: Promise<Start> } | undefined

  const assertFresh = ({ deadline }: StateEntry): void => {
    if (clock.now() >= deadline) throw new DiscoveryReadError("stale_state")
  }

  const retainState = (state: DiscoveryState, requestStart: number): StateEntry => {
    const entry = { deadline: requestStart + stateDuration(state), state }
    assertFresh(entry)
    stateEntry = entry
    return entry
  }

  const shareRefresh = (pending: Promise<StateEntry>): Promise<StateEntry> => {
    refreshPromise = pending
    const clear = () => {
      if (refreshPromise === pending) refreshPromise = undefined
    }
    pending.then(clear, clear)
    return pending
  }

  const refreshState = (): Promise<StateEntry> => {
    if (refreshPromise !== undefined) return refreshPromise
    const requestStart = clock.now()
    return shareRefresh(
      client
        .getState()
        .then((raw) => retainState(parseResponse(DiscoveryStateSchema, raw), requestStart)),
    )
  }

  const readState = async (): Promise<StateEntry> => {
    if (stateEntry !== undefined && clock.now() < stateEntry.deadline) return stateEntry
    const awaitingInitialQuery = initialQuery !== undefined
    try {
      return await refreshState()
    } catch (error) {
      // A bad cursor or query response must not fail unrelated queries/details
      // that only joined the initial request to learn the catalog state.
      if (
        awaitingInitialQuery &&
        hasKind(error, "stale_cursor", "invalid_request", "invalid_response")
      )
        return refreshState()
      throw error
    }
  }

  // The first query returns its state and data together.
  const startInitialQuery = (query: DiscoveryQuery, key: string): Promise<Start> => {
    const requestStart = clock.now()
    const promise = client.query(query).then((raw) => {
      const envelope = parseEnvelope<QueryEnvelope>(DiscoveryQueryEnvelopeSchemas[query.mode], raw)
      const { data: _data, ...state } = envelope
      return { entry: retainState(state, requestStart), envelope }
    })
    initialQuery = { key, promise }
    const clear = () => {
      if (initialQuery?.promise === promise) initialQuery = undefined
    }
    shareRefresh(promise.then(({ entry }) => entry)).then(clear, clear)
    return promise
  }

  const startQuery = async (query: DiscoveryQuery): Promise<Start> => {
    const key = JSON.stringify(query)
    const shared = initialQuery?.key === key ? initialQuery.promise : undefined
    if (shared === undefined && (stateEntry !== undefined || refreshPromise !== undefined))
      return { entry: await readState() }
    try {
      return await (shared ?? startInitialQuery(query, key))
    } catch (error) {
      // Older database deployments require explicit state. Fall back once to
      // that supported protocol; a rejected explicit query is still surfaced.
      if (hasKind(error, "invalid_request")) return { entry: await readState() }
      throw error
    }
  }

  const read = async <Value extends Envelope>(
    callerSignal: AbortSignal | undefined,
    start: () => Promise<Start>,
    request: (start: Start) => {
      readonly identity: string
      readonly load: () => Promise<unknown>
      readonly parse: (value: unknown) => Value
    },
  ): Promise<Value["data"]> => {
    if (callerSignal?.aborted) throw new DiscoveryReadError("cancelled")
    const total = AbortSignal.timeout(TOTAL_TIMEOUT_MILLISECONDS)
    const signal = callerSignal ? AbortSignal.any([callerSignal, total]) : total
    const aborted = new Promise<never>((_resolve, reject) => {
      const abort = () =>
        reject(new DiscoveryReadError(callerSignal?.aborted ? "cancelled" : "timeout"))
      signal.addEventListener("abort", abort, { once: true })
    })
    const withinBudget = <Result>(promise: Promise<Result>) => Promise.race([aborted, promise])

    const attempt = async (current: Start, useCache: boolean): Promise<Value["data"]> => {
      const { entry } = current
      assertFresh(entry)
      const { identity, load, parse } = request(current)
      const { eligibleEpoch, nextBoundary, releaseId, schemaVersion } = entry.state
      const key = [
        schemaVersion,
        providerIdentity,
        releaseId ?? "empty",
        eligibleEpoch,
        nextBoundary ?? "none",
        identity,
      ].join(":")
      const loadValid = async () => parse(await load())
      const envelope = parse(
        await withinBudget(useCache ? cache.read(key, loadValid) : loadValid()),
      )
      assertFresh(entry)
      return envelope.data
    }

    try {
      return await attempt(await withinBudget(start()), true)
    } catch (error) {
      if (!hasKind(error, "stale_state")) throw error
      stateEntry = undefined
      return attempt({ entry: await withinBudget(readState()) }, false)
    }
  }

  return {
    query: (input, signal) => {
      const query = { ...input, query: normalizeDiscoveryQuery(input.query) }
      const schema: z.ZodType<QueryEnvelope> = DiscoveryQueryEnvelopeSchemas[query.mode]
      return read(
        signal,
        () => startQuery(query),
        ({ entry: { state }, envelope }) => ({
          identity: `query:${sha256(JSON.stringify(query))}`,
          load: async () =>
            envelope ??
            client.query({
              ...query,
              expectedRelease: state.releaseId,
              expectedEpoch: state.eligibleEpoch,
            }),
          parse: (value) => parseEnvelope(schema, value, state),
        }),
      )
    },
    getPlace: (id, signal) =>
      read(
        signal,
        async () => ({ entry: await readState() }),
        ({ entry: { state } }) => ({
          identity: `detail:${id}`,
          load: () =>
            client.getPlace({
              expectedRelease: state.releaseId,
              expectedEpoch: state.eligibleEpoch,
              id,
            }),
          parse: (value) => {
            const envelope = parseEnvelope(DiscoveryDetailEnvelopeSchema, value, state)
            if (envelope.data !== null && envelope.data.place.id !== id)
              throw new DiscoveryReadError("invalid_response")
            return envelope
          },
        }),
      ),
  }
}
