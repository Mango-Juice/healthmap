// Stands in for the Supabase discovery RPCs with a small synthetic catalog.
import { createServer } from "node:http"

const REGION = "서울 강남구"
const state = {
  eligibleEpoch: "d".repeat(64),
  evaluatedAt: "2026-09-06T00:00:00.000Z",
  nextBoundary: null,
  releaseId: "e2e-playwright-current",
  schemaVersion: "discovery-serving-1",
}

const places = [
  [
    "6dd657be-fc3b-4bb8-8e67-fabbee0f2e01",
    "test-sprout-square",
    "새싹 네모식당",
    37.5707,
    126.9788,
  ],
  [
    "970347d1-7b9f-4b7d-8cd9-3674148c0e02",
    "test-rainbow-bowl",
    "무지개 한그릇 연구소",
    37.5678,
    126.9775,
  ],
  [
    "17d03b81-1376-42ad-8031-14b559f3c003",
    "test-balance-lab",
    "균형 실험실 식탁",
    37.5741,
    126.9812,
  ],
  [
    "55005f59-f094-4b30-8e8a-447b1607da04",
    "test-leaf-table",
    "잎사귀 가상 테이블",
    37.5635,
    126.9841,
  ],
  [
    "d5e59fb4-ca69-4958-866e-5930163aad05",
    "test-cloud-canteen",
    "구름 도시락 공방",
    37.5779,
    126.9724,
  ],
].map(([id, slug, name, latitude, longitude], index) => ({
  address: `${REGION} 테스트로 ${index + 1}`,
  brandId: null,
  id,
  latitude,
  listingKind: "menu_evidence",
  longitude,
  media: [],
  name,
  naverPlaceUrl: `https://map.naver.com/p/entry/place/${index + 1}`,
  officialStoreUrl: null,
  phone: null,
  region: REGION,
  slug,
  storeDescription: null,
}))

const menus = [
  { place: 0, name: "초록 그릇", form: "salad_poke", grain: true, ingredients: ["fish"] },
  { place: 0, name: "콩 곡물 접시", form: "salad_poke", vegan: true },
  { place: 1, name: "구운콩 단백 그릇", form: "main_dish", grain: true },
  { place: 1, name: "두부 곡물 그릇", form: "main_dish", vegan: true },
  { place: 2, name: "세 가지 균형 접시", form: "salad_poke", grain: true },
  { place: 2, name: "현미 채소 컵", form: "salad_poke", grain: true },
  { place: 3, name: "잎채소 콩밥", form: "salad_poke", vegan: true },
  { place: 3, name: "버섯 두부 접시", form: "main_dish", vegan: true },
  { place: 4, name: "구름 채소 도시락", form: "salad_poke", grain: true },
  { place: 4, name: "단백 콩 도시락", form: "main_dish", vegan: true },
].map(({ place, name, form, grain, vegan, ingredients = [] }, index) => ({
  applicabilityNotice: null,
  branchApplicability: "branch_confirmed",
  facts: {
    base_is_option: false,
    cooking: [],
    dietary: vegan ? "source_vegan_label" : "unknown",
    form,
    ingredients,
    ordering_note: grain ? "합성 곡물밥" : null,
    rice_base: grain ? "brown_rice" : "unknown",
    scope: "meal",
    selection_reasons: [
      form === "salad_poke" && "salad_poke",
      grain && "whole_grain",
      vegan && "dietary_meal",
    ]
      .filter(Boolean)
      .map((kind) => ({ basis: "menu_name", kind, text: name })),
  },
  id: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  name,
  placeId: places[place].id,
}))

// The first read of each query with a "cold-…" word exceeds the statement timeout, as a cold
// production read can. The word matches every place.
const COLD_WORD = /^cold-/u
const warmedQueries = new Set()

const isColdRead = ({ mode, query }) => {
  if (mode !== "places" || !query.split(" ").some((word) => COLD_WORD.test(word))) return false
  if (warmedQueries.has(query)) return false
  warmedQueries.add(query)
  return true
}

const filters = {
  all: () => true,
  grilled_steamed: ({ cooking }) => cooking.length > 0,
  plant_based: ({ dietary }) => dietary !== "unknown",
  rice: ({ form }) => form === "rice",
  salad_poke: ({ form }) => form === "salad_poke",
  whole_grain: ({ rice_base }) => rice_base !== "unknown",
}

const findPlaces = ({ east, filter, ingredient, north, query, region, south, west }) => {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word && !COLD_WORD.test(word))
  return places.flatMap((place) => {
    if (region !== undefined && region !== place.region) return []
    if (south !== undefined && (place.latitude < south || place.latitude > north)) return []
    if (west !== undefined && (place.longitude < west || place.longitude > east)) return []
    const matching = menus.filter(
      ({ facts, placeId }) =>
        placeId === place.id &&
        filters[filter](facts) &&
        (ingredient === "all" || facts.ingredients.includes(ingredient)),
    )
    const searchable = [place.name, place.address, ...matching.map(({ name }) => name)]
      .join(" ")
      .toLowerCase()
    return matching.length > 0 && words.every((word) => searchable.includes(word))
      ? [{ matchingMenuIds: matching.map(({ id }) => id), menus: matching, place }]
      : []
  })
}

const queryDiscovery = (request) => {
  const results = findPlaces(request)
  const total = results.length
  const catalogVersion = state.releaseId
  if (request.mode === "regions") {
    const bounds = {
      southWest: { latitude: 37.5635, longitude: 126.9724 },
      northEast: { latitude: 37.5779, longitude: 126.9841 },
    }
    const regions = total === 0 ? [] : [{ id: REGION, label: REGION, count: total, bounds }]
    return { catalogVersion, regions, total }
  }
  return {
    catalogVersion,
    nextCursor: null,
    results: results.slice(0, request.limit),
    sortBasis: request.region ? "region_center" : request.south ? "map_center" : "catalog_center",
    sortOrigin: total === 0 ? null : { latitude: 37.5707, longitude: 126.979 },
    total,
  }
}

const getPlace = ({ id }) => {
  const place = places.find((candidate) => candidate.id === id)
  if (place === undefined) return null
  return {
    catalogVersion: state.releaseId,
    menus: menus.filter(({ placeId }) => placeId === id),
    place,
  }
}

const isStale = ({ expectedEpoch, expectedRelease }) =>
  expectedEpoch !== undefined &&
  (expectedEpoch !== state.eligibleEpoch || expectedRelease !== state.releaseId)

createServer(async (request, response) => {
  const respond = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" })
    response.end(JSON.stringify(body))
  }
  if (request.method === "GET") return respond(200, { ready: true })
  const chunks = await request.toArray()
  const { p_request: input = {} } = JSON.parse(Buffer.concat(chunks).toString())
  if (isStale(input))
    return respond(409, {
      code: "PT409",
      message: JSON.stringify({ error: "stale_state", retry: true }),
    })
  switch (request.url) {
    case "/rest/v1/rpc/get_discovery_state":
      return respond(200, state)
    case "/rest/v1/rpc/query_discovery":
      if (isColdRead(input))
        return respond(500, {
          code: "57014",
          message: "canceling statement due to statement timeout",
        })
      return respond(200, { ...state, data: queryDiscovery(input) })
    case "/rest/v1/rpc/get_discovery_place":
      return respond(200, { ...state, data: getPlace(input) })
    default:
      return respond(404, { error: "not_found" })
  }
}).listen(process.env["LOCAL_DISCOVERY_PORT"], "127.0.0.1")
