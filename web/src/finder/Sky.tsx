// The dspbp night sky behind the whole page. Every seed has its own, and the
// galaxy map moves it along.
import { Component, onCleanup, onMount } from "solid-js"
import { Nebula, createNebula } from "./dspbp/nebula.js"

export interface SkyView {
    /** Place in the middle of the map, light years. */
    cx: number
    cy: number
    /** Pixels for a light year, now and in the usual view. */
    k: number
    usual: number
    inside: boolean
    /** Middle of the map in the window. */
    x: number
    y: number
}

let sky: Nebula | null = null
let seed = 57106829
let view: SkyView | null = null

function place(now?: number) {
    if (!sky) return
    if (!view) return sky.setView(0, 0, 26, 26, false, now)
    const { cx, cy, k, usual, inside, x, y } = view
    // The sky is centred in the window, not on the map.
    sky.setView(
        cx - (x - innerWidth / 2) / k,
        cy + (y - innerHeight / 2) / k,
        k,
        usual,
        inside,
        now,
    )
}

/** null = as usual, when there is no map. */
export function moveSky(to: SkyView | null, now?: number) {
    view = to
    place(now)
}
export function seedSky(n: number) {
    if (n === seed) return
    seed = n
    sky?.setSeed(n)
}

export const Sky: Component = () => {
    let box!: HTMLDivElement
    let gone = false
    let stop = () => {}
    onCleanup(() => {
        gone = true
        stop()
    })
    onMount(async () => {
        const made = await createNebula(box)
        if (!made.ok || gone) return
        sky = made
        const fit = () => {
            made.resize(innerWidth, innerHeight)
            place()
        }
        // It is drawn in small steps, so a slow start is no reason to give up.
        made.mayAbort = false
        made.setSeed(seed)
        fit()
        addEventListener("resize", fit)
        stop = () => {
            removeEventListener("resize", fit)
            made.setOn(false)
            sky = null
        }
    })
    return <div class="fx-sky" ref={box} aria-hidden="true" />
}
