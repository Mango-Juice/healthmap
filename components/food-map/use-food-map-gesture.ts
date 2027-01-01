import { type KeyboardEvent, type MouseEvent, type PointerEvent, useRef } from "react"
import { hasCommandKey } from "../../lib/map/adapter"

type Actions = {
  readonly collapseSheet: () => void
  readonly interact: () => void
  readonly markUserMovement: () => void
}

const MAP_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "-", "="]

/** The only links on the map are NAVER's own, such as its zoom buttons. */
const findLink = (target: EventTarget) => target instanceof Element && target.closest("a")

export function useFoodMapGesture({ collapseSheet, interact, markUserMovement }: Actions) {
  const move = () => {
    markUserMovement()
    collapseSheet()
  }
  const start = useRef<{ readonly x: number; readonly y: number }>(undefined)
  const onPointerDownCapture = (event: PointerEvent<HTMLDivElement>) => {
    if (findLink(event.target)) move()
    if (event.target instanceof Element && event.target.closest("button, a")) return
    interact()
    start.current = { x: event.clientX, y: event.clientY }
  }
  const onPointerMoveCapture = (event: PointerEvent<HTMLDivElement>) => {
    if (
      !start.current ||
      Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) < 8
    )
      return
    move()
  }
  const onPointerUpCapture = () => {
    start.current = undefined
  }
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!MAP_KEYS.includes(event.key)) return
    // The SDK moves the map by arrow key even then, so a new search still has to be offered.
    if (hasCommandKey(event)) markUserMovement()
    else move()
  }
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const link = findLink(event.target)
    if (!link || event.detail !== 0) return
    // NAVER's zoom links act on mousedown alone, so Enter has to send one.
    move()
    link.dispatchEvent(new window.MouseEvent("mousedown"))
  }
  return {
    onClickCapture,
    onPointerDownCapture,
    onPointerMoveCapture,
    onPointerUpCapture,
    onPointerCancelCapture: onPointerUpCapture,
    onKeyDownCapture,
    onWheelCapture: move,
    onDoubleClickCapture: move,
  }
}
