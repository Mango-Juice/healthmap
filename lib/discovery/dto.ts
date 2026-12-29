import { z } from "zod"
import { MenuIdSchema, PlaceIdSchema, PlaceSlugSchema } from "../domain/contracts"
import { MediaSourceUrlSchema, MediaUrlSchema, SubwayStoreUrlSchema } from "./trusted-urls"

const PointSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

const MenuFactsSchema = z.strictObject({
  scope: z.enum(["meal", "snack", "dessert", "drink", "unknown"]),
  form: z.enum(["salad_poke", "rice", "noodles", "soup", "sandwich", "main_dish", "unknown"]),
  ingredients: z.array(z.enum(["chicken", "fish", "tofu_soy"])).readonly(),
  rice_base: z.enum(["brown_rice", "mixed_grain", "barley", "unknown"]),
  base_is_option: z.boolean(),
  dietary: z.enum(["source_vegan_label", "vegan_option", "unknown"]),
  ordering_note: z.string().min(1).nullable(),
  cooking: z.array(z.enum(["grilled", "steamed", "roasted"])).readonly(),
  selection_reasons: z
    .array(
      z.strictObject({
        kind: z.enum(["salad_poke", "whole_grain", "dietary_meal", "ingredient_cooking"]),
        basis: z.enum(["menu_name", "description"]),
        text: z.string().trim().min(1),
      }),
    )
    .readonly(),
})

export const DiscoveryMediaSchema = z
  .strictObject({
    url: MediaUrlSchema,
    alt: z.string().min(1),
    sourceUrl: MediaSourceUrlSchema,
    scope: z.enum(["place", "brand"]),
    usageApproved: z.literal(true),
    subject: z.enum(["menu", "venue"]),
    menuIds: z.array(MenuIdSchema).readonly(),
    attribution: z.string().trim().min(1),
  })
  .refine(
    ({ menuIds, scope, subject }) =>
      new Set(menuIds).size === menuIds.length &&
      (subject === "menu" ? menuIds.length > 0 : scope === "place" && menuIds.length === 0),
    "Discovery media association is inconsistent",
  )

const DiscoveryMenuDtoSchema = z.strictObject({
  id: MenuIdSchema,
  placeId: PlaceIdSchema,
  name: z.string().min(1),
  facts: MenuFactsSchema,
  branchApplicability: z.enum(["branch_confirmed", "brand_common_unverified"]),
  applicabilityNotice: z.string().nullable(),
})

const placeShape = {
  id: PlaceIdSchema,
  slug: PlaceSlugSchema,
  name: z.string().min(1),
  brandId: z.string().min(1).nullable(),
  address: z.string().min(1),
  ...PointSchema.shape,
  region: z.string().min(1),
  phone: z.string().nullable(),
  naverPlaceUrl: z.string().nullable(),
  media: z.array(DiscoveryMediaSchema).readonly(),
}
export const DiscoveryPlaceDtoSchema = z.discriminatedUnion("listingKind", [
  z.strictObject({
    ...placeShape,
    listingKind: z.literal("menu_evidence"),
    storeDescription: z.null(),
    officialStoreUrl: z.null(),
  }),
  z.strictObject({
    ...placeShape,
    listingKind: z.literal("store_only"),
    storeDescription: z.string().min(1),
    officialStoreUrl: SubwayStoreUrlSchema,
  }),
])

const DiscoveryPlaceResultDtoSchema = z.strictObject({
  place: DiscoveryPlaceDtoSchema,
  menus: z.array(DiscoveryMenuDtoSchema).readonly(),
  matchingMenuIds: z.array(MenuIdSchema).readonly(),
})

const DiscoveryRegionDtoSchema = z.strictObject({
  id: z.string(),
  label: z.string(),
  count: z.number().int().nonnegative(),
  bounds: z.strictObject({ southWest: PointSchema, northEast: PointSchema }),
})

export const DiscoveryRegionsResponseSchema = z.strictObject({
  catalogVersion: z.string(),
  total: z.number().int().nonnegative(),
  regions: z.array(DiscoveryRegionDtoSchema).readonly(),
})

export const DiscoveryPlacesResponseSchema = z.strictObject({
  catalogVersion: z.string(),
  sortBasis: z.enum(["map_center", "region_center", "catalog_center"]),
  sortOrigin: PointSchema.nullable(),
  total: z.number().int().nonnegative(),
  results: z.array(DiscoveryPlaceResultDtoSchema).max(100).readonly(),
  nextCursor: z.string().nullable(),
})

export const DiscoveryDetailResponseSchema = z.strictObject({
  catalogVersion: z.string(),
  place: DiscoveryPlaceDtoSchema,
  menus: z.array(DiscoveryMenuDtoSchema).readonly(),
})

export type DiscoveryMenuDto = Readonly<z.infer<typeof DiscoveryMenuDtoSchema>>
export type DiscoveryPlaceDto = Readonly<z.infer<typeof DiscoveryPlaceDtoSchema>>
export type DiscoveryPlaceResultDto = Readonly<z.infer<typeof DiscoveryPlaceResultDtoSchema>>
export type DiscoveryRegionDto = Readonly<z.infer<typeof DiscoveryRegionDtoSchema>>
export type DiscoveryRegionsResponse = Readonly<z.infer<typeof DiscoveryRegionsResponseSchema>>
export type DiscoveryPlacesResponse = Readonly<z.infer<typeof DiscoveryPlacesResponseSchema>>
export type DiscoveryDetailResponse = Readonly<z.infer<typeof DiscoveryDetailResponseSchema>>
