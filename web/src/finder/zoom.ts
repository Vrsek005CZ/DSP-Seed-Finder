// Ctrl and the wheel change the size of the middle of the page; what is around
// it stays as it is. The map of the galaxy has a zoom of its own.
import { createSignal, onCleanup, onMount } from "solid-js"
import { page } from "./library"
import { raw } from "./model"
import { inProgram } from "./native"
import { read, write } from "./storage"

const STORAGE_KEY = "dsp-seed-finder-zoom"
const [LEAST, MOST] = [0.5, 2]
/** Pinching on a touchpad comes as small steps of the wheel with Ctrl. */
const PINCH = { below: 50, speed: 0.01 }

const within = (n: number) => Math.min(MOST, Math.max(LEAST, n))
const PAGES = ["cards", "results", "saved", "averages"] as const
type Zooms = Partial<Record<ReturnType<typeof page>, number>>
function readZooms(): Zooms {
    const from = raw(read(STORAGE_KEY))
    return Object.fromEntries(
        PAGES.flatMap((p) => {
            const n = from[p]
            return typeof n === "number" && n > 0 ? [[p, within(n)]] : []
        }),
    )
}
/** Each page has its own. */
const [zooms, setZooms] = createSignal(readZooms())
export const zoom = () => zooms()[page()] ?? 1
export function setZoom(n: number) {
    const next = { ...zooms(), [page()]: within(Math.round(n * 1000) / 1000) }
    setZooms(next)
    write(STORAGE_KEY, next)
}
/** To the next whole ten percent. */
const step = (up: boolean) => Math.round(zoom() * 10 + (up ? 1 : -1)) / 10

/** Changes the size so that what is at this height stays there. */
function zoomTo(n: number, middle: HTMLElement, x: number, y: number) {
    const list = middle.querySelector(".fx-scroll")
    // The top of the results is always in sight, so it cannot hold the place.
    const top = list?.querySelector(".rs-top")?.getBoundingClientRect().bottom
    const held = document.elementFromPoint(x, Math.max(y, (top ?? 0) + 4))
    const old = held?.getBoundingClientRect()
    setZoom(n)
    if (!list || !held || !old?.height || !list.contains(held)) return
    const now = held.getBoundingClientRect()
    const moved = now.top - old.top
    const grown = ((y - old.top) / old.height) * (now.height - old.height)
    list.scrollTop += (moved + grown) / zoom()
}

export function useZoom(middle: () => HTMLElement) {
    const wheel = (e: WheelEvent) => {
        const at = e.target
        if (!e.ctrlKey || !(at instanceof Element)) return
        if (at.closest(".gx-map")) return
        // Nor does the browser make everything bigger.
        e.preventDefault()
        if (page() === "galaxy" || !middle().contains(at) || !e.deltaY) return
        const isPinch = !e.deltaMode && Math.abs(e.deltaY) < PINCH.below
        const next = isPinch
            ? zoom() * Math.exp(-e.deltaY * PINCH.speed)
            : step(e.deltaY < 0)
        zoomTo(next, middle(), e.clientX, e.clientY)
    }
    // On the web these keys belong to the browser.
    const key = (e: KeyboardEvent) => {
        if (!e.ctrlKey || e.altKey || page() === "galaxy") return
        const next = { "+": step(true), "=": step(true), "-": step(false) }
        const n = e.key === "0" ? 1 : next[e.key as keyof typeof next]
        if (!n) return
        e.preventDefault()
        const { left, top, width, height } = middle().getBoundingClientRect()
        zoomTo(n, middle(), left + width / 2, top + height / 2)
    }
    onMount(() => {
        document.addEventListener("wheel", wheel, { passive: false })
        if (inProgram) document.addEventListener("keydown", key)
        onCleanup(() => {
            document.removeEventListener("wheel", wheel)
            document.removeEventListener("keydown", key)
        })
    })
}
