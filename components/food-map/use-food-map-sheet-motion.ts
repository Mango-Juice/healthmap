import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react"

import type { MapCover } from "../../lib/map/adapter"

export const compactSheetQuery = "(max-width: 899px)"
const dragIntentThreshold = 8
const velocityThreshold = 0.35

type SheetDrag = {
  readonly element: HTMLButtonElement
  readonly pointerId: number
  readonly startOffset: number
  readonly startX: number
  readonly startY: number
  dragging: boolean
  lastTime: number
  lastY: number
}

type SheetSnap = {
  readonly collapsedOffset: number
  readonly offset: number
  readonly velocity: number
}

type SheetMotionProperties = {
  readonly expanded: boolean
  readonly onExpandedChange: (expanded: boolean) => void
  readonly selectedId: string | undefined
}

const clampSheetOffset = (offset: number, collapsedOffset: number): number =>
  Math.min(collapsedOffset, Math.max(0, offset))

export const chooseFoodMapSheetExpanded = ({
  collapsedOffset,
  offset,
  velocity,
}: SheetSnap): boolean => {
  if (velocity <= -velocityThreshold) return true
  if (velocity >= velocityThreshold) return false
  return offset < collapsedOffset / 2
}

const moveSheet = (stack: HTMLElement | null, offset: number): void =>
  stack?.style.setProperty("--hm-food-map-sheet-offset", `${offset}px`)

type SheetParts = {
  readonly panel: Element
  readonly bar: Element | null
  readonly content: Element
  readonly body: Element
}

const findSheetParts = (panel: Element | null): SheetParts | undefined => {
  const content = panel?.lastElementChild
  const body = content?.firstElementChild
  if (!panel || !content || !body) return undefined
  return { panel, bar: panel.firstElementChild, content, body }
}

const measureSheet = ({ panel, bar, content, body }: SheetParts, placeSelected: boolean) => {
  const style = getComputedStyle(panel)
  const panelBounds = panel.getBoundingClientRect()
  const contentBounds = content.getBoundingClientRect()
  const bodyBounds = body.getBoundingClientRect()
  const barHeight = bar?.getBoundingClientRect().height ?? 0
  const border =
    Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth)
  const collapsedHeight = placeSelected
    ? barHeight + Math.min(content.clientHeight, bodyBounds.height) + border
    : Number.parseFloat(style.getPropertyValue("--hm-food-map-sheet-peek"))
  const collapsedOffset = Math.max(0, panelBounds.height - collapsedHeight)
  const geometry = [panelBounds, contentBounds, bodyBounds]
    .flatMap(({ width, height }) => [width, height])
    .concat(collapsedOffset)
    .join()
  return { collapsedOffset, geometry }
}

export function useFoodMapSheetMotion({
  expanded,
  onExpandedChange,
  selectedId,
}: SheetMotionProperties) {
  const stackRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const activeDrag = useRef<SheetDrag | undefined>(undefined)
  const committedOffset = useRef(0)
  const measuredGeometry = useRef<string>(undefined)
  const suppressPointerClick = useRef(false)

  const measure = useCallback((): boolean => {
    const stack = stackRef.current
    const parts = findSheetParts(panelRef.current)
    if (!stack || !parts) return false

    const { collapsedOffset, geometry } = measureSheet(parts, selectedId !== undefined)
    const changed = measuredGeometry.current !== undefined && measuredGeometry.current !== geometry
    measuredGeometry.current = geometry
    committedOffset.current = collapsedOffset
    if (activeDrag.current === undefined) {
      moveSheet(stack, expanded ? 0 : collapsedOffset)
    }
    return changed
  }, [expanded, selectedId])

  /** What the collapsed sheet hides of the map, wherever its animation currently is. */
  const readCover = (): MapCover | undefined => {
    const stack = stackRef.current
    if (!stack || !window.matchMedia(compactSheetQuery).matches) return undefined
    measure()
    // The stack holds the dock while it shows, then the consent slot, then the panel. An empty slot
    // starts where the panel does. Layout offsets leave out the transform that is still running.
    const tops = [...stack.children].flatMap((child) =>
      child instanceof HTMLElement ? [child.offsetTop + committedOffset.current] : [],
    )
    const clearTop = tops.at(0)
    const top = tops.at(-2)
    return clearTop === undefined || top === undefined ? undefined : { clearTop, top }
  }

  const restoreCommittedStop = useCallback((): void => {
    const drag = activeDrag.current
    if (drag?.element.hasPointerCapture(drag.pointerId)) {
      drag.element.releasePointerCapture(drag.pointerId)
    }
    activeDrag.current = undefined
    stackRef.current?.removeAttribute("data-dragging")
    measure()
  }, [measure])

  useLayoutEffect(() => {
    restoreCommittedStop()
    const parts = findSheetParts(panelRef.current)
    if (!parts) return

    const observer = new ResizeObserver(() => {
      // The initial notification can arrive after pointerdown without a resize.
      // Cancel only if dimensions changed since the gesture's last measurement.
      const resized = measure()
      if (resized && activeDrag.current !== undefined) restoreCommittedStop()
    })
    for (const part of [parts.panel, parts.content, parts.body]) observer.observe(part)
    return () => observer.disconnect()
  }, [measure, restoreCommittedStop])

  useEffect(() => {
    const media = window.matchMedia(compactSheetQuery)
    window.addEventListener("resize", restoreCommittedStop)
    media.addEventListener("change", restoreCommittedStop)
    return () => {
      window.removeEventListener("resize", restoreCommittedStop)
      media.removeEventListener("change", restoreCommittedStop)
    }
  }, [restoreCommittedStop])

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (activeDrag.current !== undefined) {
      restoreCommittedStop()
      return
    }
    if (!window.matchMedia(compactSheetQuery).matches || !event.isPrimary || event.button !== 0)
      return
    suppressPointerClick.current = false
    measure()
    activeDrag.current = {
      element: event.currentTarget,
      pointerId: event.pointerId,
      startOffset: expanded ? 0 : committedOffset.current,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      lastTime: event.timeStamp,
      lastY: event.clientY,
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const drag = activeDrag.current
    if (drag === undefined || drag.pointerId !== event.pointerId) return
    const distanceX = event.clientX - drag.startX
    const distanceY = event.clientY - drag.startY
    if (!drag.dragging) {
      if (Math.abs(distanceY) < dragIntentThreshold || Math.abs(distanceY) <= Math.abs(distanceX))
        return
      drag.element.setPointerCapture(event.pointerId)
      drag.dragging = true
      stackRef.current?.setAttribute("data-dragging", "true")
    }
    event.preventDefault()
    const offset = clampSheetOffset(drag.startOffset + distanceY, committedOffset.current)
    moveSheet(stackRef.current, offset)
    drag.lastTime = event.timeStamp
    drag.lastY = event.clientY
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const drag = activeDrag.current
    if (drag === undefined || drag.pointerId !== event.pointerId) return
    activeDrag.current = undefined
    if (!drag.dragging) return

    event.preventDefault()
    if (drag.element.hasPointerCapture(event.pointerId)) {
      drag.element.releasePointerCapture(event.pointerId)
    }
    const elapsed = event.timeStamp - drag.lastTime
    const velocity = elapsed > 0 ? (event.clientY - drag.lastY) / elapsed : 0
    const offset = clampSheetOffset(
      drag.startOffset + event.clientY - drag.startY,
      committedOffset.current,
    )
    const nextExpanded = chooseFoodMapSheetExpanded({
      collapsedOffset: committedOffset.current,
      offset,
      velocity,
    })
    stackRef.current?.removeAttribute("data-dragging")
    moveSheet(stackRef.current, nextExpanded ? 0 : committedOffset.current)
    suppressPointerClick.current = true
    onExpandedChange(nextExpanded)
  }

  const onPointerCancel = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (activeDrag.current?.pointerId === event.pointerId) restoreCommittedStop()
  }

  const onClick = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    if (suppressPointerClick.current && event.detail !== 0) {
      event.preventDefault()
      event.stopPropagation()
      suppressPointerClick.current = false
      return
    }
    onExpandedChange(!expanded)
  }

  return {
    panelRef,
    readCover,
    stackRef,
    toggleProps: {
      onClick,
      onLostPointerCapture: onPointerCancel,
      onPointerCancel,
      onPointerDown,
      onPointerMove,
      onPointerUp,
    },
  }
}
