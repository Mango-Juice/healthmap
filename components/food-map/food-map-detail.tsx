"use client"

import Image from "next/image"
import Link from "next/link"
import { type RefObject, useEffect, useState } from "react"
import { captureProductAnalytics } from "../../lib/analytics/browser"
import {
  type DiscoveryDetailResponse,
  DiscoveryDetailResponseSchema,
  type DiscoveryPlaceDto,
  type DiscoveryPlaceResultDto,
} from "../../lib/discovery/dto"
import { selectDiscoveryMedia } from "../../lib/discovery/media"
import { presentDiscoveryMenuName } from "../../lib/discovery/menu-selection"
import { buildDirectionsUrl, buildDiscoveryPlaceInfoUrl } from "../../lib/discovery/place-links"
import { loadResource } from "../../lib/http/load-resource"
import { Icon } from "../ui/health-map-icons"
import { ActionButton } from "../ui/health-map-primitives"
import hidden from "../ui/visually-hidden.module.css"
import { FoodMapStoreCategory } from "./food-map-category-tags"
import compact from "./food-map-compact-action.module.css"
import styles from "./food-map-detail.module.css"
import { FoodMapLoadingStatus } from "./food-map-loading-status"
import { FoodMapMenuList } from "./food-map-menu-list"

type Properties = {
  readonly expanded: boolean
  /** Whether a search word or a menu category narrowed the results. */
  readonly filtered: boolean
  readonly onClose: () => void
  readonly result: DiscoveryPlaceResultDto
  readonly titleRef: RefObject<HTMLHeadingElement | null>
}

export function FoodMapDetail({ expanded, filtered, onClose, result, titleRef }: Properties) {
  const { place } = result
  const [detail, setDetail] = useState<DiscoveryDetailResponse | "loading" | "failed">("loading")
  const [detailAttempt, setDetailAttempt] = useState(0)
  // The server ignores `attempt`; a changed address is what loads the detail again.
  const detailRequestUrl = `/api/places/${encodeURIComponent(place.id)}?attempt=${detailAttempt}`
  useEffect(() => {
    setDetail("loading")
    return loadResource(detailRequestUrl, DiscoveryDetailResponseSchema, setDetail, () =>
      setDetail("failed"),
    )
  }, [detailRequestUrl])
  const menus = typeof detail === "object" ? detail.menus : result.menus
  const matchingMenus = menus.filter((menu) => result.matchingMenuIds.includes(menu.id))
  const otherMenus = menus.filter((menu) => !result.matchingMenuIds.includes(menu.id))
  const firstMenu = matchingMenus[0]
  const image = selectDiscoveryMedia(place.media, result.matchingMenuIds)
  const storeOnly = place.listingKind === "store_only"

  return (
    <section className={styles["detail"]} data-expanded={expanded}>
      <div className={styles["scrollBody"]}>
        <div className={styles["detailBody"]}>
          <header className={styles["placeHeading"]}>
            <div className={styles["placeToolbar"]}>
              <button aria-label="장소에서 돌아가기" onClick={onClose} type="button">
                <Icon name="arrow-left" />
                <span>돌아가기</span>
              </button>
            </div>
            <h2 ref={titleRef} tabIndex={-1}>
              {place.name}
            </h2>
          </header>
          <p className={styles["address"]}>{place.address}</p>
          {storeOnly ? (
            <p className={styles["storeSummary"]}>
              {place.storeDescription}
              <FoodMapStoreCategory brandId={place.brandId} />
              <small>이 지점의 상세 메뉴는 아직 등록되지 않았어요.</small>
            </p>
          ) : null}
          {firstMenu ? (
            <p className={styles["quickMenu"]}>
              {presentDiscoveryMenuName(firstMenu.name)}
              {matchingMenus.length > 1 ? <span> 외 {matchingMenus.length - 1}가지</span> : null}
            </p>
          ) : null}
          <VisitActions place={place} />
          {storeOnly ? null : (
            <p className={styles["tagMeaning"]}>
              태그는 음식과 메뉴에서 확인된 특징이며, 건강 효과를 보장하지 않아요.
            </p>
          )}
          {detail === "loading" ? (
            <div className={styles["detailRequestState"]}>
              <FoodMapLoadingStatus label="상세 정보를 확인하고 있어요." />
            </div>
          ) : null}
          {detail === "failed" ? (
            <div className={styles["detailRequestState"]} role="alert">
              <span>추가 정보를 불러오지 못했어요.</span>
              <ActionButton
                onClick={() => setDetailAttempt((value) => value + 1)}
                variant="secondary"
              >
                상세 정보 다시 불러오기
              </ActionButton>
            </div>
          ) : null}
          <div className={styles["detailMore"]}>
            {image ? <PlacePhoto image={image} /> : null}
            {storeOnly ? null : (
              <>
                <FoodMapMenuList
                  menus={matchingMenus}
                  title={filtered ? "조건에 맞는 메뉴" : "메뉴"}
                />
                <FoodMapMenuList menus={otherMenus} title="함께 살펴볼 메뉴" />
              </>
            )}
          </div>
          <div className={styles["detailMore"]}>
            <p className={styles["mapProvider"]}>
              {place.officialStoreUrl
                ? "장소 정보는 서브웨이 공식 사이트, 길찾기는 네이버 지도로 연결돼요."
                : "장소 정보와 길찾기는 네이버 지도로 연결돼요."}
            </p>
            {place.phone ? (
              <a className={styles["phoneAction"]} href={`tel:${place.phone}`}>
                <span>전화하기</span>
                {place.phone}
              </a>
            ) : null}
            {storeOnly ? null : (
              <Link
                className={styles["suggestionLink"]}
                href={`/suggest?${new URLSearchParams({ placeId: place.id })}`}
              >
                바뀐 메뉴 알려주기
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function VisitActions({ place }: { readonly place: DiscoveryPlaceDto }) {
  return (
    <>
      <div className={styles["visitActions"]}>
        <a
          aria-describedby="food-map-place-link-note"
          className={`${styles["visitAction"]} ${compact["compactAction"]}`}
          href={place.officialStoreUrl ?? buildDiscoveryPlaceInfoUrl(place)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="arrow-up-right" />
          <span>장소 정보 보기</span>
        </a>
        <a
          aria-label={`${place.name} 길찾기`}
          className={`${styles["visitAction"]} ${compact["compactAction"]}`}
          data-primary="true"
          href={buildDirectionsUrl(place)}
          onClick={() =>
            captureProductAnalytics({
              event: "directions_opened",
              properties: { place_id: place.id, source: "naver_route" },
            })
          }
          rel="noopener noreferrer"
          target="_blank"
        >
          <Icon name="navigation" />
          <span>길찾기</span>
        </a>
      </div>
      <p className={hidden["visuallyHidden"]} id="food-map-place-link-note">
        {place.officialStoreUrl
          ? "서브웨이 공식 매장 페이지를 새 창에서 엽니다."
          : place.naverPlaceUrl
            ? "네이버 지도의 장소 페이지를 새 창에서 엽니다."
            : "네이버 지도에서 지역과 장소 이름으로 검색한 결과를 새 창에서 엽니다."}
      </p>
    </>
  )
}

type PlacePhotoProperties = {
  readonly image: NonNullable<ReturnType<typeof selectDiscoveryMedia>>
}

function PlacePhoto({ image }: PlacePhotoProperties) {
  const [failedUrl, setFailedUrl] = useState<string>()
  if (image.url === failedUrl) return null
  return (
    <figure className={styles["placePhoto"]}>
      <div className={styles["officialImage"]}>
        <Image
          alt={image.alt}
          height={400}
          loading="lazy"
          onError={() => setFailedUrl(image.url)}
          referrerPolicy="no-referrer"
          sizes="(max-width: 899px) 100vw, 352px"
          src={image.url}
          width={800}
        />
      </div>
      <figcaption>{image.attribution}</figcaption>
    </figure>
  )
}
