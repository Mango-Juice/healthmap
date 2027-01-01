"use client"

import { type ComponentProps, type SubmitEvent, useEffect, useRef, useState } from "react"
import { z } from "zod"
import { type Suggestion, SuggestionSchema } from "../../lib/suggestions/contracts"
import { Icon } from "../ui/health-map-icons"
import { ActionButton, StatusAlert } from "../ui/health-map-primitives"
import styles from "./suggestion-form.module.css"

const REQUEST_TIMEOUT_MILLISECONDS = 5_000
const SuggestionReplySchema = z.strictObject({ state: z.enum(["queued", "duplicate"]) })

/** In the order they appear, so the first wrong one can take focus. */
const FIELD_NAMES = ["placeUrl", "text", "evidenceUrl"] as const
type FieldName = (typeof FIELD_NAMES)[number]
const LINK_ERROR = "https://로 시작하는 링크를 붙여주세요."
const TEXT_ERROR = "10자 이상 적어주세요."

type Outcome = Pick<ComponentProps<typeof StatusAlert>, "description" | "title" | "tone">

const ACCEPTED = {
  queued: {
    tone: "success",
    title: "제안을 접수했어요",
    description: "내용을 확인한 뒤 반영 여부를 결정해요.",
  },
  duplicate: {
    tone: "success",
    title: "이미 접수된 제안이에요",
    description: "검토를 기다려 주세요.",
  },
} as const satisfies Record<string, Outcome>
const FAILED: Outcome = {
  tone: "error",
  title: "접수하지 못했어요",
  description: "입력 내용은 그대로 있어요. 잠시 후 다시 보내주세요.",
}
const LIMITED: Outcome = {
  tone: "error",
  title: "오늘은 더 보낼 수 없어요",
  description: "하루에 받을 수 있는 제안이 다 찼어요. 내일 다시 보내주세요.",
}

type Properties = {
  readonly placeUrl: string
  readonly context?: { readonly name: string; readonly address: string } | undefined
  readonly accepting: boolean
}

export function SuggestionForm({ placeUrl, context, accepting }: Properties) {
  const [kind, setKind] = useState<Suggestion["kind"]>(placeUrl ? "menu_correction" : "place_add")
  const [textLength, setTextLength] = useState(0)
  const [placeLink, setPlaceLink] = useState(context ? "" : placeUrl)
  const [outcome, setOutcome] = useState<Outcome>()
  const [invalid, setInvalid] = useState<readonly FieldName[]>([])
  const [busy, setBusy] = useState(false)
  const requestId = useRef<string | null>(null)
  const previousPayload = useRef("")
  const outcomeRef = useRef<HTMLDivElement>(null)
  const linkedPlace = kind === "menu_correction" && context !== undefined

  useEffect(() => {
    if (outcome) outcomeRef.current?.scrollIntoView({ block: "nearest" })
  }, [outcome])

  /** Marks a wrong field until its content changes. */
  const describeField = (name: FieldName, helpId: string) => {
    const wrong = invalid.includes(name)
    return {
      "aria-describedby": wrong ? `${helpId} ${name}-error` : helpId,
      "aria-invalid": wrong || undefined,
    }
  }
  const clearError = (name: FieldName): void =>
    setInvalid((current) => current.filter((candidate) => candidate !== name))

  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy || !accepting) return
    const form = event.currentTarget
    const data = new FormData(form)
    const fields = {
      kind: data.get("kind"),
      placeUrl: data.get("placeUrl"),
      text: data.get("text"),
      evidenceUrl: data.get("evidenceUrl"),
    }
    const payload = JSON.stringify(fields)
    // Resending unchanged input keeps its request id, so the server can spot the duplicate.
    if (payload !== previousPayload.current) requestId.current = crypto.randomUUID()
    previousPayload.current = payload
    const parsed = SuggestionSchema.safeParse({ requestId: requestId.current, ...fields })
    setOutcome(undefined)
    if (!parsed.success) {
      const wrong = FIELD_NAMES.filter((name) =>
        parsed.error.issues.some(({ path }) => path[0] === name),
      )
      setInvalid(wrong)
      const field = wrong[0] && form.elements.namedItem(wrong[0])
      // The link of an already chosen place has no visible field to correct.
      if (field instanceof HTMLElement && field.getAttribute("type") !== "hidden") field.focus()
      else setOutcome(FAILED)
      return
    }
    setInvalid([])
    setBusy(true)
    try {
      const response = await fetch("/api/suggestions", {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
      })
      if (response.status === 429) {
        setOutcome(LIMITED)
        return
      }
      if (!response.ok) throw new Error(`Suggestion request failed: ${response.status}`)
      const { state } = SuggestionReplySchema.parse(await response.json())
      setOutcome(ACCEPTED[state])
    } catch {
      setOutcome(FAILED)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={styles["form"]} noValidate onSubmit={submit}>
      <fieldset className={styles["kindGroup"]}>
        <legend>무엇을 알려주실래요?</legend>
        <div className={styles["kindChoices"]}>
          <label>
            <input
              name="kind"
              type="radio"
              value="place_add"
              checked={kind === "place_add"}
              onChange={() => setKind("place_add")}
            />
            <span>새로운 장소</span>
          </label>
          <label>
            <input
              name="kind"
              type="radio"
              value="menu_correction"
              checked={kind === "menu_correction"}
              onChange={() => setKind("menu_correction")}
            />
            <span>메뉴 수정</span>
          </label>
        </div>
      </fieldset>
      {linkedPlace ? (
        <div className={styles["placeContext"]}>
          <Icon name="map-pin" />
          <div>
            <span className={styles["help"]}>알려주실 장소</span>
            <strong>{context.name}</strong>
            <p>{context.address}</p>
          </div>
          <input type="hidden" name="placeUrl" value={placeUrl} />
        </div>
      ) : (
        <div className={styles["field"]}>
          <label htmlFor="suggest-place">장소 링크</label>
          <input
            id="suggest-place"
            name="placeUrl"
            type="url"
            value={placeLink}
            onChange={(event) => {
              setPlaceLink(event.currentTarget.value)
              clearError("placeUrl")
            }}
            placeholder="https://map.naver.com/…"
            maxLength={2048}
            {...describeField("placeUrl", "suggest-place-help")}
            required
          />
          {invalid.includes("placeUrl") ? (
            <FieldError message={LINK_ERROR} name="placeUrl" />
          ) : null}
          <p className={styles["help"]} id="suggest-place-help">
            지도나 공식 매장 페이지의 링크를 붙여주세요.
          </p>
        </div>
      )}
      <div className={styles["field"]}>
        <label htmlFor="suggest-text">알려주실 내용</label>
        <textarea
          id="suggest-text"
          name="text"
          minLength={10}
          maxLength={2000}
          rows={5}
          required
          onChange={(event) => {
            setTextLength(event.currentTarget.value.length)
            clearError("text")
          }}
          placeholder={
            kind === "place_add"
              ? "어떤 곳이고, 어떤 메뉴를 먹을 수 있는지 알려주세요."
              : "메뉴 이름과 달라진 구성이나 판매 여부를 알려주세요."
          }
          {...describeField("text", "suggestion-guidance")}
        />
        {invalid.includes("text") ? <FieldError message={TEXT_ERROR} name="text" /> : null}
        <div className={styles["fieldFoot"]}>
          <p className={styles["help"]} id="suggestion-guidance">
            10자 이상 적어주세요. 개인 연락처는 남기지 마세요.
          </p>
          <span className={styles["count"]}>{textLength.toLocaleString("ko-KR")} / 2,000</span>
        </div>
      </div>
      <div className={styles["field"]}>
        <label htmlFor="suggest-evidence">확인할 수 있는 링크</label>
        <input
          id="suggest-evidence"
          name="evidenceUrl"
          type="url"
          placeholder="https://…"
          maxLength={2048}
          onChange={() => clearError("evidenceUrl")}
          {...describeField("evidenceUrl", "suggest-evidence-help")}
          required
        />
        {invalid.includes("evidenceUrl") ? (
          <FieldError message={LINK_ERROR} name="evidenceUrl" />
        ) : null}
        <p className={styles["help"]} id="suggest-evidence-help">
          메뉴판이나 공식 메뉴처럼 내용을 확인할 수 있는 공개 페이지를 남겨주세요.
        </p>
      </div>
      {outcome ? (
        <div ref={outcomeRef}>
          <StatusAlert {...outcome} />
        </div>
      ) : null}
      <div className={styles["submitRow"]}>
        <p className={styles["help"]}>제안은 확인 후 반영되며, 바로 공개되지 않아요.</p>
        <ActionButton type="submit" loading={busy} disabled={!accepting} variant="primary">
          {accepting ? "제안 보내기" : "접수 준비 중"}
        </ActionButton>
      </div>
    </form>
  )
}

function FieldError({ message, name }: { readonly message: string; readonly name: FieldName }) {
  return (
    <p className={styles["error"]} id={`${name}-error`}>
      {message}
    </p>
  )
}
