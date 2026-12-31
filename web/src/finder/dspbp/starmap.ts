// The star map: all stars of a galaxy from above and, after zooming into one of
// them, its planets on their orbits.
//
// Adapted from dsp-handcraft (dspbp.com) by zoujack018, web/src/seed-app.js,
// commit eeac3a3. https://github.com/zoujack018/dsp-handcraft - GPL-3.0-only.
// From there come the colours and sizes of the stars, the lines between near
// ones, the placing of names, the zooming and the layout of a system. Changed:
// rewritten in TypeScript for the data of this page, names of planets go under
// them with everything that is there, and the sky is shared with the page.
import type { MapGalaxy, MapPlanet, MapStar } from "../galaxy"
import { ResourceKey, StarKind, starInfo, themeInfo } from "../game"
import { moveSky } from "../Sky"
import { PlanetLook, createReal, planetLook } from "./real.js"

export type Range = "system" | "6" | "12" | "all"

export interface MapTexts {
    lightYears(n: number): string
    /** Second line under the name of a star that is pointed at. */
    about(star: MapStar): string
    planet(p: MapPlanet): string
    icon(key: ResourceKey): string
}
export interface MapEvents {
    texts: MapTexts
    onStar(index: number): void
    onPlanet(index: number | null): void
    onInside(inside: boolean): void
    onRange(range: Range): void
}
export type StarMap = ReturnType<typeof createStarMap>

// ---------- the look of stars ----------

/** Lowest and highest luminosity of each kind. */
const LUMINOSITY: Record<StarKind, [number, number]> = {
    M: [0.787, 0.893],
    K: [0.893, 0.965],
    G: [0.965, 1.044],
    F: [1.044, 1.132],
    A: [1.132, 1.398],
    B: [1.398, 2.023],
    O: [2.024, 2.511],
    redGiant: [0.834, 1.117],
    yellowGiant: [1.0, 1.3],
    whiteGiant: [1.3, 1.7],
    blueGiant: [1.653, 2.661],
    whiteDwarf: [0.275, 0.472],
    neutronStar: [0.618, 0.786],
    blackHole: [0.167, 0.212],
}
const SEQUENCE: StarKind[] = ["M", "K", "G", "F", "A", "B", "O"]
/** Colder than M and hotter than O. */
const EDGES = ["#ff5a4a", "#5f95ff"] as const

const mix = (a: string, b: string, t: number) =>
    `#${[1, 3, 5]
        .map((i) => {
            const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16))
            return Math.round(x! * (1 - t) + y! * t)
                .toString(16)
                .padStart(2, "0")
        })
        .join("")}`

/** Further from white. The shader makes dots so bright that their colour would
 *  hardly show. */
const vivid = (color: string) =>
    `#${[1, 3, 5]
        .map((i) => {
            const c = parseInt(color.slice(i, i + 2), 16)
            return Math.round(Math.max(0, 255 - (255 - c) * 1.7))
                .toString(16)
                .padStart(2, "0")
        })
        .join("")}`

/** Stars of one kind differ: a brighter one leans to the hotter kind. */
function toneOf(s: MapStar) {
    const [low, high] = LUMINOSITY[s.kind]
    const u = Math.min(1, Math.max(0, (s.luminosity - low) / (high - low)))
    let color = starInfo(s.kind).color
    const i = SEQUENCE.indexOf(s.kind)
    if (i >= 0) {
        const next = SEQUENCE[u < 0.5 ? i - 1 : i + 1]
        const to = next ? starInfo(next).color : EDGES[u < 0.5 ? 0 : 1]
        color = mix(color, to, Math.abs(u - 0.5))
    }
    return { color, dot: vivid(color), glow: 0.55 + 0.5 * u }
}

const TWINKLE = 0.1
/** Periods and phases of the two waves that make a star twinkle. */
function twinkleOf(seed: number, i: number) {
    let s = (seed * 2654435761 + i * 40503 + 0x5eed) | 0
    const random = () => {
        s = (s + 0x6d2b79f5) | 0
        let t = Math.imul(s ^ (s >>> 15), 1 | s)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const turn = Math.PI * 2
    return [
        3 + random() * 3,
        1.7 + random() * 1.3,
        random() * turn,
        random() * turn,
    ] as const
}
const twinkle = (
    [p1, p2, a, b]: ReturnType<typeof twinkleOf>,
    seconds: number,
) =>
    1 +
    TWINKLE *
        (0.65 * Math.sin((2 * Math.PI * seconds) / p1 + a) +
            0.35 * Math.sin((2 * Math.PI * seconds) / p2 + b))

const isRemnant = (k: StarKind) => starInfo(k).group === "remnant"
/** Radius of a dot. The game enlarges far stars so that the size on the screen
 *  grows with the 0.4th power of the real one. */
const dotRadius = (s: MapStar) => {
    const f = Math.min(2.4, Math.max(0.3, s.radius) ** 0.4)
    return isRemnant(s.kind) ? Math.max(4.8, 4.8 * f) : 4.6 * f
}

// ---------- the lines between stars ----------

type Point = readonly [number, number]
function cross(a: Point, b: Point, c: Point, d: Point) {
    const side = (p: Point, q: Point, r: Point) =>
        (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return (
        side(c, d, a) * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0
    )
}

/** Joins near stars into small constellations: nearest pairs first, at most
 *  three lines from a star, seven stars in a group, no loops, no crossing. */
export function constellations(stars: MapStar[]): [number, number][] {
    const pairs: [number, number, number][] = []
    const nearest = stars.map(() => Infinity)
    stars.forEach((s, i) => {
        for (let j = i + 1; j < stars.length; j++) {
            const [a, b] = [s.position, stars[j]!.position]
            const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
            pairs.push([i, j, d])
            nearest[i] = Math.min(nearest[i]!, d)
            nearest[j] = Math.min(nearest[j]!, d)
        }
    })
    const far = nearest.sort((a, b) => a - b)[stars.length >> 1]! * 1.8
    pairs.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1])
    const root = stars.map((_, i) => i)
    const find = (i: number): number =>
        root[i] === i ? i : (root[i] = find(root[i]!))
    const size = stars.map(() => 1)
    const lines = stars.map(() => 0)
    const at = (i: number): Point => [stars[i]!.x, stars[i]!.y]
    const out: [number, number][] = []
    for (const [i, j, d] of pairs) {
        if (d > far) break
        const [li, lj] = [lines[i]!, lines[j]!]
        if (li >= 3 || lj >= 3 || (li >= 2 && lj >= 2)) continue
        const [a, b] = [find(i), find(j)]
        if (a === b || size[a]! + size[b]! > 7) continue
        const crossing = out.some(
            ([p, q]) =>
                p !== i &&
                p !== j &&
                q !== i &&
                q !== j &&
                cross(at(i), at(j), at(p), at(q)),
        )
        if (crossing) continue
        root[a] = b
        size[b]! += size[a]!
        lines[i]!++
        lines[j]!++
        out.push([i, j])
    }
    return out
}

// ---------- the look of a system ----------

/** Radius of the star in the middle, before it is scaled. */
const SUN: Record<StarKind, number> = {
    O: 20,
    B: 19,
    A: 18,
    F: 18,
    G: 17,
    K: 16,
    M: 15,
    redGiant: 23,
    yellowGiant: 23,
    whiteGiant: 23,
    blueGiant: 23,
    whiteDwarf: 14,
    neutronStar: 17,
    blackHole: 20,
}
const SUN_SCALE = 1.2
/** Bodies are drawn large, not to scale. */
const BODY = { giant: 30, planet: 15, moon: 12 }
/** The least free space next to the star, between neighbours with all their
 *  moons, next to a giant, and between its moons; it is scaled like the bodies. */
const SPACE = { sun: 40, planet: 16, giant: 18, moon: 12 }
const MOST_SCALE = 1.7
/** Seconds for one trip: 75 for the first planet, the others by the ratio of
 *  their real periods, squeezed when it would take too long. */
const planetLap = (ratio: number) => {
    const x = 75 * ratio
    return x <= 240 ? x : 450 - 210 * Math.exp(-(x - 240) / 210)
}
const moonLap = (period: number) =>
    Math.min(60, Math.max(20, 20 * (period / 900) ** 0.66))
/** The core does not say where on its orbit a planet is, so they are spread. */
const startAngle = (p: MapPlanet) => 0.7 + p.index * 2.39996

const looks = new Map<number, PlanetLook>()
function lookOf(theme: number) {
    let look = looks.get(theme)
    if (!look) {
        const [base, feat] = themeInfo(theme).look
        looks.set(theme, (look = planetLook({ theme, base, feat })))
    }
    return look
}

// ---------- helpers ----------

type Box = readonly [left: number, top: number, right: number, bottom: number]
const overlap = (a: Box, b: Box, gapX = 0, gapY = 0) =>
    a[0] < b[2] + gapX &&
    b[0] < a[2] + gapX &&
    a[1] < b[3] + gapY &&
    b[1] < a[3] + gapY

/** Whether a line goes through a box; grazing the edge does not count. */
function lineHits([x1, y1, x2, y2]: Box, box: Box) {
    const [l, t, r, b] = [box[0] + 2, box[1] + 2, box[2] - 2, box[3] - 2]
    const [dx, dy] = [x2 - x1, y2 - y1]
    let [from, to] = [0, 1]
    for (const [p, q] of [
        [-dx, x1 - l],
        [dx, r - x1],
        [-dy, y1 - t],
        [dy, b - y1],
    ] as const) {
        if (p === 0) {
            if (q < 0) return false
            continue
        }
        if (p < 0) from = Math.max(from, q / p)
        else to = Math.min(to, q / p)
        if (from > to) return false
    }
    return true
}

const NS = "http://www.w3.org/2000/svg"
function shape(tag: string, name: string, into: Element) {
    const el = document.createElementNS(NS, tag)
    el.setAttribute("class", name)
    into.append(el)
    return el
}
const put = (el: Element, values: Record<string, number>) => {
    for (const [name, n] of Object.entries(values))
        el.setAttribute(name, n.toFixed(1))
}
const visible = (el: SVGElement, on: boolean) =>
    (el.style.display = on ? "" : "none")

interface View {
    cx: number
    cy: number
    /** Pixels for a light year; inside a system how much it is spread. */
    k: number
}
/** One star of the map. */
interface Dot {
    s: MapStar
    r: number
    tone: ReturnType<typeof toneOf>
    wave: ReturnType<typeof twinkleOf>
    /** Place and radius on the screen. */
    sx: number
    sy: number
    sr: number
    /** Light years from the middle of the view. */
    d: number
    /** 0 = near, 1 = far and therefore faint. */
    faint: number
    rank: number
    label: HTMLElement
    /** What is written in it. */
    key: string
    /** Size of the label with icons and without them. */
    full: Point
    bare: Point
    icons: number
    shown: boolean
    /** Only without WebGL. */
    circle: SVGElement | null
    /** Around stars that the cards ask for. */
    mark: SVGElement
}
/** One planet of the open system. */
interface Body {
    p: MapPlanet
    r: number
    host: Body | null
    moons: Body[]
    orbit: number
    /** How far it reaches with its moons. */
    reach: number
    angle: number
    speed: number
    sx: number
    sy: number
    ring: SVGElement
    circle: SVGElement | null
    label: HTMLElement
    size: Point
    spot: number
    shown: boolean
    hidden: number
}

/** The most names on the map at once. */
const MOST_NAMES = 18
/** Radius of the view, light years: closest, and after leaving a system. */
const CLOSEST = 2.6
const AFTER_LEAVING = 3.2
/** Circles around the start, light years. */
const RINGS = [6, 12, 18, 24, 30]
/** Pushing this much further at the end of the zoom goes in or out. */
const PUSH = Math.log(1.35)
const WHEEL = 0.002
const FOLLOW_WHEEL = 120
const FOLLOW_HAND = 70
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)"

export function createStarMap(box: HTMLElement, events: MapEvents) {
    const { texts } = events
    const svg = shape("svg", "gx-svg", box) as SVGSVGElement
    const labels = document.createElement("div")
    labels.className = "gx-labels"
    const real = createReal(box, svg)
    const canvas = box.querySelector<HTMLCanvasElement>("canvas.real")
    const scale = document.createElement("div")
    scale.className = "gx-scale"
    scale.append(document.createElement("i"), document.createElement("span"))
    box.append(labels, scale)

    const still = matchMedia("(prefers-reduced-motion: reduce)")
    const gone = new AbortController()
    const { signal } = gone

    let g: MapGalaxy | null = null
    let chosen = 0
    let planet: number | null = null
    let inside = false
    let [W, H] = [1, 1]
    /** Middle of the map in the window. */
    let middle: Point = [0, 0]
    const view: View = { cx: 0, cy: 0, k: 1 }
    /** The view is exactly this one; it is kept when the size changes. */
    let preset: Range | null = "12"
    let range: Range | null = null
    /** Where the wheel or the hand wants to get; the view follows smoothly. */
    let goal: (View & { tau: number }) | null = null
    let goalAt = 0
    let tween: { a: View; b: View; t0: number } | null = null
    let push = 0
    let before: { view: View; preset: Range | null } | null = null
    let frameId = 0
    let dirty = false
    let onScreen = false
    let starsAt = 0
    let clock = 0
    let last = 0
    let hover: number | null = null
    let marked = new Set<number>()
    let withLines = true
    let withRare = true

    let dots: Dot[] = []
    let byRank: Dot[] = []
    let byLight: Dot[] = []
    let lines: { from: Dot; to: Dot; el: SVGElement }[] = []
    let rings: { r: number; el: SVGElement; text: SVGElement }[] = []
    let homeRing: SVGElement
    let ring: SVGElement
    let system: {
        star: MapStar
        bodies: Body[]
        roots: Body[]
        /** Scale of bodies, and of the star on top of that. */
        u: number
        sun: number
        circle: SVGElement | null
    } | null = null
    /** Places taken by controls over the map. */
    let taken: Box[] | null = null

    // ----- the view -----

    const half = () => Math.min(W, H) / 2
    const alive = () => onScreen && document.visibilityState === "visible"
    const moving = () => alive() && !still.matches

    function viewOf(m: Range): View {
        if (m === "system") return { cx: 0, cy: 0, k: 1 }
        if (m === "6" || m === "12") {
            const { x, y } = dots[m === "6" ? chosen : 0]!.s
            return { cx: x, cy: y, k: Math.max(0.5, (half() - 26) / +m) }
        }
        const b = [-13, -13, 13, 13] as [number, number, number, number]
        for (const { s } of dots) {
            b[0] = Math.min(b[0], s.x - 1)
            b[1] = Math.min(b[1], s.y - 1)
            b[2] = Math.max(b[2], s.x + 1)
            b[3] = Math.max(b[3], s.y + 1)
        }
        // Room for names on both sides.
        const k = Math.min((W - 140) / (b[2] - b[0]), (H - 40) / (b[3] - b[1]))
        return {
            cx: (b[0] + b[2]) / 2,
            cy: (b[1] + b[3]) / 2,
            k: Math.max(0.5, k),
        }
    }
    const usual = () => viewOf("12").k
    const limits = (): Point =>
        inside
            ? [0.7, 4]
            : [Math.min(viewOf("all").k, usual()) * 0.6, half() / CLOSEST]
    /** Which of the named views this one is closest to. */
    function rangeNow(): Range {
        if (inside) return "system"
        const R = half() / view.k
        const [r6, r12, all] = (["6", "12", "all"] as const).map(
            (m) => half() / viewOf(m).k,
        ) as [number, number, number]
        if (R <= Math.min(9, Math.sqrt(r6 * r12))) return "6"
        return R <= Math.min(18, Math.sqrt(r12 * Math.max(all, r12)))
            ? "12"
            : "all"
    }

    /** Zooming is even on a logarithmic scale and one point does not move. */
    function between(a: View, b: View, e: number): View {
        const zoom = Math.log(b.k / a.k)
        const k = a.k * Math.exp(zoom * e)
        if (Math.abs(zoom) < 0.02)
            return {
                k,
                cx: a.cx + (b.cx - a.cx) * e,
                cy: a.cy + (b.cy - a.cy) * e,
            }
        const x = (a.cx * a.k - b.cx * b.k) / (a.k - b.k)
        const y = (a.cy * a.k - b.cy * b.k) / (a.k - b.k)
        return {
            k,
            cx: x - ((x - a.cx) * a.k) / k,
            cy: y - ((y - a.cy) * a.k) / k,
        }
    }
    function halt() {
        tween = null
        goal = null
        push = 0
    }
    function jump(m: Range) {
        halt()
        Object.assign(view, viewOf(m))
        preset = m
        redraw()
    }
    function glide(m: Range) {
        halt()
        preset = m
        if (still.matches) return jump(m)
        flashRings()
        tween = { a: { ...view }, b: viewOf(m), t0: performance.now() }
        redraw()
    }
    function follow(now: number) {
        const to = goal!
        const dt = goalAt ? Math.min(64, now - goalAt) : 16
        goalAt = now
        const e = still.matches ? 1 : 1 - Math.exp(-dt / to.tau)
        const next = between({ ...view }, to, e)
        const there =
            Math.abs(Math.log(to.k / next.k)) * half() < 0.3 &&
            Math.hypot(to.cx - next.cx, to.cy - next.cy) * to.k < 0.3
        const { cx, cy, k } = there ? to : next
        Object.assign(view, { cx, cy, k })
        if (there) goal = null
    }
    function aim(tau: number) {
        if (!goal) {
            goal = { ...view, tau }
            goalAt = 0
        }
        goal.tau = tau
        return goal
    }

    // ----- frames -----

    function redraw() {
        dirty = true
        wake()
    }
    function wake() {
        if (!frameId && g && onScreen) frameId = requestAnimationFrame(frame)
    }
    function frame(now: number) {
        frameId = 0
        if (tween) {
            const t = Math.min(1, Math.max(0, (now - tween.t0) / 300))
            Object.assign(view, between(tween.a, tween.b, 1 - (1 - t) ** 3))
            if (t >= 1) {
                Object.assign(view, tween.b)
                tween = null
            }
            dirty = true
        }
        if (goal) {
            follow(now)
            dirty = true
        }
        if (inside && moving()) {
            if (last) clock += Math.min(now - last, 100) / 1000
            last = now
            dirty = true
        } else last = 0
        if (dirty) {
            dirty = false
            draw(now)
        } else if (now - starsAt > 80) paintStars(now)
        if (tween || goal || moving()) wake()
    }

    function draw(now = performance.now()) {
        if (!g) return
        const m = rangeNow()
        if (m !== range) events.onRange((range = m))
        const [ox, oy] = [W / 2 - view.cx * view.k, H / 2 + view.cy * view.k]
        moveSky(
            {
                ...(inside ? skyBehind() : view),
                usual: usual(),
                inside,
                x: middle[0],
                y: middle[1],
            },
            now,
        )
        if (inside) drawSystem(ox, oy, now)
        else drawGalaxy(ox, oy, now)
        drawScale()
    }
    /** Inside a system the sky stays where it was around that star. */
    const skyBehind = (): View => {
        const { x, y } = dots[chosen]!.s
        return { cx: x, cy: y, k: half() / AFTER_LEAVING }
    }

    function drawScale() {
        const n = inside
            ? 0
            : ([0.5, 1, 2, 3, 5, 10, 20].find((x) => x * view.k >= 56) ?? 50)
        scale.hidden = !n
        if (!n) return
        const [bar, text] = scale.children as unknown as HTMLElement[]
        bar!.style.width = `${(n * view.k).toFixed(0)}px`
        const say = texts.lightYears(n)
        if (text!.textContent !== say) text!.textContent = say
    }

    // ----- labels -----

    /** Fills a label: the name, a note under it, icons. */
    function write(
        el: HTMLElement,
        name: string,
        icons: ResourceKey[],
        note?: string,
    ) {
        const b = document.createElement("b")
        b.textContent = name
        el.replaceChildren(b)
        if (note) {
            const small = document.createElement("small")
            small.textContent = note
            el.append(small)
        }
        if (!icons.length) return
        const row = document.createElement("span")
        row.className = "ics"
        for (const key of icons) {
            const img = document.createElement("img")
            img.src = texts.icon(key)
            img.alt = ""
            row.append(img)
        }
        el.append(row)
    }
    function makeLabel(className: string) {
        const el = document.createElement("div")
        el.className = `gx-lab off ${className}`
        return el
    }
    /** Places taken by the controls over the map. */
    function controls() {
        if (taken) return taken
        const at = box.getBoundingClientRect()
        const over = box.parentElement!.querySelectorAll(
            ".gx-over, .gx-scale:not([hidden])",
        )
        taken = Array.from(over)
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width)
            .map((r) => [
                r.left - at.left - 6,
                r.top - at.top - 6,
                r.right - at.left + 6,
                r.bottom - at.top + 6,
            ])
        return taken
    }

    // ----- the galaxy -----

    function buildGalaxy() {
        system = null
        svg.replaceChildren()
        const ringGroup = shape("g", "rings", svg)
        rings = RINGS.map((r) => ({
            r,
            el: shape("circle", "ring", ringGroup),
            text: shape("text", "ring-t", ringGroup),
        }))
        const lineGroup = shape("g", "lines", svg)
        const dotGroup = shape("g", "dots", svg)
        homeRing = shape("circle", "home-ring", svg)
        ring = shape("circle", "sel-ring", svg)
        dots = g!.stars.map((s) => {
            const tone = toneOf(s)
            const circle = real.ok ? null : shape("circle", "dot", dotGroup)
            circle?.setAttribute("fill", tone.color)
            const el = makeLabel(s.index ? "" : "home")
            el.dataset.star = String(s.index)
            return {
                s,
                r: dotRadius(s),
                tone,
                wave: twinkleOf(g!.seed, s.index),
                sx: 0,
                sy: 0,
                sr: 0,
                d: 0,
                faint: 0,
                rank: 0,
                label: el,
                key: "",
                full: [0, 0],
                bare: [0, 0],
                icons: 0,
                shown: false,
                circle,
                mark: shape("circle", "mark-ring", svg),
            }
        })
        lines = constellations(g!.stars).map(([i, j]) => ({
            from: dots[i]!,
            to: dots[j]!,
            el: shape("path", "line", lineGroup),
        }))
        labels.replaceChildren(...dots.map((n) => n.label))
        writeNames()
    }

    /** Writes the names that have changed and measures them. The others stay as
     *  they are, so that a click never falls between two pictures. */
    function writeNames() {
        const changed = dots.filter((n) => {
            const { s } = n
            const [on, over] = [s.index === chosen, s.index === hover]
            const icons = withRare || on || over ? s.rare : []
            const key = `${icons.length} ${on} ${over}`
            if (n.key === key) return false
            n.key = key
            n.icons = icons.length
            n.label.classList.toggle("on", on)
            write(n.label, s.name, icons, over ? texts.about(s) : undefined)
            return true
        })
        const size = ({ label }: Dot): Point => [
            label.offsetWidth,
            label.offsetHeight,
        ]
        const were = changed.map((n) => n.label.classList.contains("bare"))
        for (const n of changed) n.label.classList.remove("bare")
        for (const n of changed) n.full = size(n)
        for (const n of changed) n.label.classList.add("bare")
        for (const n of changed) n.bare = size(n)
        changed.forEach((n, i) => n.label.classList.toggle("bare", were[i]))
        sortNames()
    }
    /** Who gets a name first when there is no room for all. */
    function sortNames() {
        const first = ({ s }: Dot) =>
            s.index === hover
                ? 0
                : s.index === 0
                  ? 1
                  : s.index === chosen
                    ? 2
                    : marked.has(s.index)
                      ? 3
                      : s.kind === "blackHole" || s.kind === "neutronStar"
                        ? 4
                        : null
        for (const n of dots)
            n.rank =
                first(n) ??
                (n.s.kind === "O" || n.s.kind === "blueGiant"
                    ? 4
                    : isRemnant(n.s.kind)
                      ? 5
                      : n.s.rare.length
                        ? 6
                        : 7)
        byRank = [...dots]
        byLight = [...dots].sort(
            (a, b) =>
                (first(a) ?? 9) - (first(b) ?? 9) ||
                b.s.luminosity - a.s.luminosity,
        )
    }

    /** 0 up to `a` light years, 1 from `b` on, smooth in between. */
    const ramp = (a: number, b: number, R: number) => {
        const t = Math.log(R / a) / Math.log(b / a)
        const u = Math.min(1, Math.max(0, t))
        return u * u * (3 - 2 * u)
    }

    function paintStars(now: number) {
        starsAt = now
        if (inside || !real.begin()) return
        const t = now / 1000
        for (const n of dots)
            real.star(
                n.sx,
                n.sy,
                n.sr,
                n.s.kind,
                n.tone.dot,
                1 - 0.5 * n.faint,
                n.tone.glow,
                still.matches ? 1 : twinkle(n.wave, t),
            )
    }

    function drawGalaxy(ox: number, oy: number, now: number) {
        const { k } = view
        const R = half() / k
        for (const { r, el, text } of rings) {
            put(el, { cx: ox, cy: oy, r: r * k })
            put(text, { x: ox, y: oy - r * k - 6 })
            text.textContent = texts.lightYears(r)
        }
        // Far stars are smaller and fainter. Far from the start, or from the
        // middle of the view once it moves away from the start.
        const small = Math.min(1, Math.max(0.6, Math.min(W, H) / 640))
        const size = small * (k / usual()) ** 0.3
        const away = Math.hypot(view.cx, view.cy)
        const beyond = (d: number, r: number) =>
            away > 0
                ? Math.min(1, Math.max(0, (d - r) / Math.min(2, away)))
                : Number(d > r)
        const [near6, near12] = [1 - ramp(8, 10, R), 1 - ramp(16, 20, R)]
        const bodies: [Box, Dot][] = []
        for (const n of dots) {
            const { s } = n
            n.sx = ox + s.x * k
            n.sy = oy - s.y * k
            n.d =
                away > 0 ? Math.hypot(s.x - view.cx, s.y - view.cy) : s.distance
            n.faint =
                s.index === chosen || s.index === hover
                    ? 0
                    : Math.max(
                          beyond(n.d, 6.5) * near6,
                          beyond(n.d, 12.5) * near12,
                      )
            const r = n.r * size
            n.sr =
                (isRemnant(s.kind) ? Math.max(3.4, r) : r) *
                (1 - 0.45 * n.faint)
            if (n.circle) {
                put(n.circle, { cx: n.sx, cy: n.sy, r: n.sr })
                n.circle.style.opacity = String(1 - 0.5 * n.faint)
            }
            const m = n.sr + 2
            if (
                n.faint < 0.5 &&
                n.sx > -20 &&
                n.sx < W + 20 &&
                n.sy > -20 &&
                n.sy < H + 20
            )
                bodies.push([[n.sx - m, n.sy - m, n.sx + m, n.sy + m], n])
        }
        paintStars(now)

        const strokes: Box[] = []
        for (const { from, to, el } of lines) {
            const [dx, dy] = [to.sx - from.sx, to.sy - from.sy]
            const long = Math.hypot(dx, dy)
            const [a, b] = [from.sr + 3, to.sr + 3]
            const on = withLines && long - a - b >= 4
            visible(el, on)
            if (!on) continue
            const [ux, uy] = [dx / long, dy / long]
            const line: Box = [
                from.sx + ux * a,
                from.sy + uy * a,
                to.sx - ux * b,
                to.sy - uy * b,
            ]
            const [x1, y1, x2, y2] = line.map((v) => v.toFixed(1))
            el.setAttribute("d", `M${x1} ${y1}L${x2} ${y2}`)
            const faint = Math.max(from.faint, to.faint)
            el.style.strokeOpacity = (0.42 - 0.31 * faint).toFixed(2)
            if (faint < 0.5) strokes.push(line)
        }

        for (const n of dots) {
            const on = marked.has(n.s.index)
            visible(n.mark, on)
            if (on) put(n.mark, { cx: n.sx, cy: n.sy, r: n.sr + 6 })
        }
        const home = dots[0]!
        visible(homeRing, !marked.has(0))
        put(homeRing, { cx: home.sx, cy: home.sy, r: home.sr + 5 })
        const sel = dots[chosen]!
        visible(ring, chosen > 0)
        put(ring, { cx: sel.sx, cy: sel.sy, r: sel.sr + 9 })

        const names = placeNames(ox, away > 0, bodies, strokes)
        for (const { r, text } of rings) {
            const y = oy - r * k - 6
            const at: Box = [ox - 18, y - 12, ox + 18, y + 4]
            visible(text, !names.some((n) => overlap(n, at)))
        }
    }

    /** Tries places around each star: beside it, above, below; away from the
     *  middle first, clear of lines if it can be. */
    function placeNames(
        ox: number,
        moved: boolean,
        bodies: [Box, Dot][],
        strokes: Box[],
    ) {
        const placed: Box[] = []
        const avoid = controls()
        const m = rangeNow()
        // A name that is already there holds on to its place a little.
        const held = (n: Dot) => n.d - (moved && n.shown ? 2 : 0)
        if (m !== "all")
            byRank.sort((a, b) => a.rank - b.rank || held(a) - held(b))
        for (const n of m === "all" ? byLight : byRank) {
            let spot: { left: boolean; box: Box; bare: boolean } | undefined
            if (
                placed.length < MOST_NAMES &&
                n.faint < (moved && n.shown ? 0.8 : 0.5) &&
                n.sx > -n.sr &&
                n.sx < W + n.sr &&
                n.sy > -n.sr &&
                n.sy < H + n.sr
            ) {
                const marked = n.s.index === chosen || n.s.index === 0
                const gap = n.sr + (marked ? 12 : 6)
                const out = n.sx < ox - 1
                const sizes = [{ size: n.full, bare: false }]
                if (n.icons) sizes.push({ size: n.bare, bare: true })
                for (const { size, bare } of sizes) {
                    const [w, h] = size
                    const rows = [n.sy - 9, n.sy - h + 4, n.sy - 2]
                    const free = [
                        [out, rows[0]!],
                        [!out, rows[0]!],
                        [out, rows[1]!],
                        [out, rows[2]!],
                        [!out, rows[1]!],
                        [!out, rows[2]!],
                    ]
                        .map(([left, y]) => {
                            const x = left ? n.sx - gap - w : n.sx + gap
                            return {
                                left: left as boolean,
                                box: [
                                    x,
                                    y as number,
                                    x + w,
                                    (y as number) + h,
                                ] as Box,
                                bare,
                            }
                        })
                        .filter(
                            ({ box: b }) =>
                                b[0] >= 4 &&
                                b[2] <= W - 4 &&
                                b[1] >= 4 &&
                                b[3] <= H - 4 &&
                                !placed.some((p) => overlap(p, b, 4, 2)) &&
                                !bodies.some(
                                    ([o, of]) => of !== n && overlap(o, b),
                                ) &&
                                !avoid.some((c) => overlap(c, b)),
                        )
                    spot =
                        free.find(
                            (f) => !strokes.some((s) => lineHits(s, f.box)),
                        ) ?? free[0]
                    if (spot) break
                }
            }
            n.shown = !!spot
            const { classList, style } = n.label
            classList.toggle("off", !spot)
            if (!spot) continue
            placed.push(spot.box)
            classList.toggle("bare", spot.bare)
            classList.toggle("left", spot.left)
            style.transform = `translate(${spot.box[0].toFixed(1)}px, ${spot.box[1].toFixed(1)}px)`
        }
        return placed
    }

    // ----- one system -----

    function buildSystem() {
        const star = g!.stars[chosen]!
        svg.replaceChildren()
        const orbits = shape("g", "orbits", svg)
        const flat = (color: string) => {
            if (real.ok) return null
            const el = shape("circle", "dot", svg)
            el.setAttribute("fill", color)
            return el
        }
        const circle = flat(starInfo(star.kind).color)
        const first = Math.min(
            ...star.planets
                .filter((p) => p.around === null)
                .map((p) => p.period),
        )
        const bodies = star.planets.map((p): Body => {
            const moon = p.around !== null
            const el = makeLabel("orb")
            write(
                el,
                texts.planet(p),
                p.has.map(([key]) => key),
            )
            el.dataset.planet = String(p.index)
            return {
                p,
                r: p.giant ? BODY.giant : moon ? BODY.moon : BODY.planet,
                host: null,
                moons: [],
                orbit: 0,
                reach: 0,
                angle: startAngle(p),
                speed:
                    (2 * Math.PI) /
                    (moon ? moonLap(p.period) : planetLap(p.period / first)),
                sx: 0,
                sy: 0,
                ring: shape("circle", moon ? "orbit moon" : "orbit", orbits),
                circle: flat(themeInfo(p.theme).look[0]),
                label: el,
                size: [0, 0],
                spot: -1,
                shown: false,
                hidden: -Infinity,
            }
        })
        const near = (a: Body, b: Body) => a.p.orbit - b.p.orbit
        for (const b of bodies) {
            b.host = bodies.find((h) => h.p.index === b.p.around) ?? null
            b.host?.moons.push(b)
        }
        for (const b of bodies) b.moons.sort(near)
        ring = shape("circle", "sel-ring", svg)
        system = {
            star,
            bodies,
            roots: bodies.filter((b) => !b.host).sort(near),
            u: 1,
            sun: SUN_SCALE,
            circle,
        }
        labels.replaceChildren(...bodies.map((b) => b.label))
        for (const b of bodies)
            b.size = [b.label.offsetWidth, b.label.offsetHeight]
        layoutSystem()
    }

    /** Orbits follow one another by their order, with the same free space between
     *  them. Bodies are as large as they can be with enough of it on the way
     *  around. */
    function layoutSystem() {
        if (!system) return
        const { bodies, roots, star } = system
        const small = Math.min(1, Math.max(0.6, Math.min(W, H) / 640))
        const sun = SUN[star.kind]
        system.sun =
            Math.max(sun * SUN_SCALE, ...bodies.map((b) => b.r * 1.05)) / sun
        system.u = small
        if (!roots.length) return
        // Room under the outermost planet for its name.
        const edge = half() - 34
        let end = sun * system.sun + SPACE.sun
        for (const b of roots) {
            b.reach = b.r
            b.moons.forEach((m, i) => {
                m.orbit = b.reach + (i ? SPACE.moon : SPACE.giant) + m.r
                b.reach = m.orbit + m.r
            })
            b.orbit = end + b.reach
            end = b.orbit + b.reach + SPACE.planet
        }
        const outer = roots[roots.length - 1]!
        const u = Math.max(
            0.2,
            Math.min(MOST_SCALE * small, edge / (outer.orbit + outer.reach)),
        )
        system.u = u
        /** Free space that is left is divided among all. */
        const spare = Math.max(
            0,
            Math.min(
                Math.max(half() * 0.55, half() - 90),
                edge - outer.reach * u,
            ) -
                outer.orbit * u,
        )
        const n = roots.length
        roots.forEach((b, i) => {
            const share =
                n > 1 ? (spare * (i + 0.5)) / (n - 0.5) : Math.min(spare, 40)
            b.orbit = b.orbit * u + share
            for (const m of b.moons) m.orbit *= u
        })
    }

    /** Bodies grow with the zoom too, but slower than the orbits, and shrink
     *  together with them, so that they never come closer to each other. */
    const bodyScale = () => system!.u * Math.min(view.k, view.k ** 0.5)

    function drawSystem(ox: number, oy: number, now: number) {
        const { star, bodies, roots, sun, circle } = system!
        const { k } = view
        const u = bodyScale()
        for (const b of [...roots, ...bodies.filter((m) => m.host)]) {
            const a = b.angle + b.speed * clock
            const [cx, cy, r] = b.host
                ? [b.host.sx, b.host.sy, b.orbit * k]
                : [ox, oy, b.orbit * k]
            b.sx = cx + Math.cos(a) * r
            b.sy = cy - Math.sin(a) * r
            put(b.ring, { cx, cy, r })
            if (b.circle) put(b.circle, { cx: b.sx, cy: b.sy, r: b.r * u })
        }
        const sunR = SUN[star.kind] * sun * u
        if (circle) put(circle, { cx: ox, cy: oy, r: sunR * 0.82 })
        if (real.begin()) {
            real.sun(ox, oy, sunR * 0.82, star.kind, toneOf(star).color)
            for (const b of bodies) {
                const a = b.angle + b.speed * clock
                real.planet(
                    b.sx,
                    b.sy,
                    b.r * u,
                    lookOf(b.p.theme),
                    ox,
                    oy,
                    // A locked planet keeps one side towards the star.
                    b.p.locked ? -a : clock * 0.3 + b.angle * 5,
                )
            }
        }
        const sel = bodies.find((b) => b.p.index === planet)
        visible(ring, !!sel)
        if (sel) put(ring, { cx: sel.sx, cy: sel.sy, r: sel.r * u + 6 })
        placePlanetNames(ox, oy, u, sunR, now)
    }

    /** Under the planet if there is room, else beside it or above. A name keeps
     *  its place while it can, and does not come back at once. */
    function placePlanetNames(
        ox: number,
        oy: number,
        u: number,
        sunR: number,
        now: number,
    ) {
        const { bodies } = system!
        const s = sunR * 1.15
        const solid: [Box, Body | null][] = [
            [[ox - s, oy - s, ox + s, oy + s], null],
            ...bodies.map((b): [Box, Body] => {
                const r = b.r * u + 2
                return [[b.sx - r, b.sy - r, b.sx + r, b.sy + r], b]
            }),
        ]
        const placed: Box[] = []
        const avoid = controls()
        // The chosen planet first, then the ones that have the least room.
        const order = [...bodies].sort(
            (a, b) =>
                Number(b.p.index === planet) - Number(a.p.index === planet) ||
                Number(!!b.host) - Number(!!a.host),
        )
        for (const b of order) {
            const [w, h] = b.size
            const r = b.r * u
            const spots: Point[] = [
                [b.sx - w / 2, b.sy + r + 6],
                [b.sx + r + 9, b.sy - h / 2],
                [b.sx - r - 9 - w, b.sy - h / 2],
                [b.sx - w / 2, b.sy - r - 8 - h],
            ]
            const boxAt = (j: number): Box => {
                const [x, y] = spots[j]!
                return [x, y, x + w, y + h]
            }
            const free = (j: number) => {
                const at = boxAt(j)
                return (
                    at[0] >= 6 &&
                    at[2] <= W - 6 &&
                    at[1] >= 6 &&
                    at[3] <= H - 6 &&
                    !placed.some((p) => overlap(p, at)) &&
                    !solid.some(([o, of]) => of !== b && overlap(o, at)) &&
                    !avoid.some((c) => overlap(c, at))
                )
            }
            let j =
                b.spot >= 0 && b.shown && free(b.spot)
                    ? b.spot
                    : spots.findIndex((_, i) => free(i))
            if (j >= 0 && !b.shown && now - b.hidden < 400) j = -1
            b.label.classList.toggle("off", j < 0)
            b.label.classList.toggle("on", b.p.index === planet)
            if (j < 0) {
                if (b.shown) b.hidden = now
                b.shown = false
                continue
            }
            b.spot = j
            b.shown = true
            placed.push(boxAt(j))
            b.label.classList.toggle("mid", j === 0 || j === 3)
            b.label.classList.toggle("left", j === 2)
            const [x, y] = spots[j]!
            b.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
        }
    }

    // ----- going in and out -----

    /** The old picture zooms away while the new one appears. */
    function crossfade(into: boolean, x: number, y: number) {
        if (still.matches || !onScreen) return
        draw()
        const ghost = document.createElement("div")
        ghost.className = "gx-ghost"
        // Right after drawing, the picture can still be copied.
        if (canvas?.width && real.ok) {
            const copy = document.createElement("canvas")
            copy.width = canvas.width
            copy.height = canvas.height
            copy.getContext("2d")!.drawImage(canvas, 0, 0)
            ghost.append(copy)
        }
        ghost.append(svg.cloneNode(true), labels.cloneNode(true))
        box.append(ghost)
        const origin = `${Math.min(W, Math.max(0, x))}px ${Math.min(H, Math.max(0, y))}px`
        const [out, come] = into ? [1.8, 0.55] : [0.6, 1.5]
        const timing = { duration: 240, easing: EASE }
        ghost.style.transformOrigin = origin
        const remove = () => ghost.remove()
        ghost
            .animate(
                [{ opacity: 1 }, { opacity: 0, transform: `scale(${out})` }],
                { ...timing, fill: "forwards" },
            )
            .finished.then(remove, remove)
        for (const el of [svg, labels, canvas]) {
            if (!el) continue
            el.style.transformOrigin = origin
            el.animate(
                [
                    { opacity: 0, transform: `scale(${come})` },
                    { opacity: 1, transform: "none" },
                ],
                timing,
            )
        }
    }
    function enter(i: number) {
        if (!g) return
        const n = dots[i]!
        if (!inside) before = { view: { ...(goal ?? view) }, preset }
        crossfade(true, n.sx, n.sy)
        const other = i !== chosen
        chosen = i
        inside = true
        clock = 0
        hover = null
        taken = null
        if (other) {
            planet = null
            events.onStar(i)
        }
        events.onInside(true)
        buildSystem()
        jump("system")
    }
    /** `back` = to the view from before, else right above the star. */
    function leave(back: boolean) {
        if (!inside) return false
        crossfade(false, W / 2, H / 2)
        inside = false
        taken = null
        events.onInside(false)
        buildGalaxy()
        const { x, y } = dots[chosen]!.s
        halt()
        preset = null
        if (back && before?.preset) jump(before.preset)
        else
            Object.assign(
                view,
                back && before
                    ? before.view
                    : { cx: x, cy: y, k: half() / AFTER_LEAVING },
            )
        before = null
        redraw()
        return true
    }

    // ----- hands -----

    let ringTimer = 0
    /** The circles of distance show only while it moves. */
    function flashRings(ms = 1600) {
        box.classList.add("rings")
        clearTimeout(ringTimer)
        ringTimer = window.setTimeout(() => box.classList.remove("rings"), ms)
    }

    function zoomAt(f: number, px: number, py: number, tau = FOLLOW_WHEEL) {
        if (!g) return
        tween = null
        flashRings()
        const [least, most] = limits()
        const v = goal ?? view
        const from = v.k
        const to = Math.min(most, Math.max(least, from * f))
        if (f > 1 !== push > 0) push = 0
        push += Math.log((from * f) / to)
        if (!inside && push >= PUSH) return enter(starNear(px, py))
        if (inside && push <= -PUSH) return void leave(false)
        if (to === from) return
        const [x, y] = [px - W / 2, py - H / 2]
        const [wx, wy] = [v.cx + x / from, v.cy - y / from]
        Object.assign(aim(tau), { k: to, cx: wx - x / to, cy: wy + y / to })
        preset = null
        redraw()
    }
    /** The star to go into: the one under the pointer, else in the middle. */
    function starNear(px: number, py: number) {
        const nearest = (x: number, y: number) => {
            const d = (n: Dot) => Math.hypot(n.sx - x, n.sy - y)
            return dots.reduce((a, n) => (d(n) < d(a) ? n : a))
        }
        const n = nearest(px, py)
        return Math.hypot(n.sx - px, n.sy - py) <= 40
            ? n.s.index
            : nearest(W / 2, H / 2).s.index
    }
    /** The star or planet at a place on the screen. */
    function hit(px: number, py: number, target: EventTarget | null) {
        const at = target instanceof Element ? target.closest(".gx-lab") : null
        const data = (at as HTMLElement | null)?.dataset
        const name = inside ? data?.planet : data?.star
        if (name !== undefined) return Number(name)
        const round = inside
            ? system!.bodies.map((b) => ({
                  i: b.p.index,
                  d: Math.hypot(b.sx - px, b.sy - py),
                  r: b.r * bodyScale() + 5,
              }))
            : dots.map((n) => ({
                  i: n.s.index,
                  d: Math.hypot(n.sx - px, n.sy - py),
                  r: Math.max(n.sr + 7, 13),
              }))
        const best = round
            .filter(({ d, r }) => d < r)
            .sort((a, b) => a.d - b.d)[0]
        return best?.i ?? null
    }
    function point(i: number | null) {
        box.classList.toggle("over", i !== null)
        if (inside || i === hover) return
        hover = i
        writeNames()
        redraw()
    }

    const pointers = new Map<number, Point>()
    let drag: { x: number; y: number; from: View; moved: boolean } | null = null
    let pinch = 0
    let pressed: EventTarget | null = null
    const local = (e: MouseEvent): Point => {
        const r = box.getBoundingClientRect()
        return [e.clientX - r.left, e.clientY - r.top]
    }
    const listen = <K extends keyof HTMLElementEventMap>(
        name: K,
        fn: (e: HTMLElementEventMap[K]) => void,
    ) => box.addEventListener(name, fn, { signal, passive: false })

    listen("pointerdown", (e) => {
        if (!g || (e.pointerType === "mouse" && e.button !== 0)) return
        const [x, y] = local(e)
        pressed = e.target
        pointers.set(e.pointerId, [x, y])
        box.setPointerCapture(e.pointerId)
        drag = { x, y, from: { ...(goal ?? view) }, moved: pointers.size > 1 }
        if (pointers.size > 1) {
            const [a, b] = [...pointers.values()] as [Point, Point]
            pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1
        }
    })
    listen("pointermove", (e) => {
        if (!g) return
        const [x, y] = local(e)
        if (!pointers.has(e.pointerId)) {
            if (e.pointerType === "mouse") point(hit(x, y, e.target))
            return
        }
        pointers.set(e.pointerId, [x, y])
        if (pointers.size > 1) {
            const [a, b] = [...pointers.values()] as [Point, Point]
            const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1
            const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
            zoomAt(d / pinch, mx, my, FOLLOW_HAND)
            pinch = d
            return
        }
        if (!drag) return
        if (!drag.moved) {
            if (Math.hypot(x - drag.x, y - drag.y) < 4) return
            drag.moved = true
            halt()
            drag.from = { ...view }
        }
        flashRings()
        box.classList.add("drag")
        const v = aim(FOLLOW_HAND)
        const { cx, cy } = drag.from
        if (inside) {
            v.cx = cx - (x - drag.x) / v.k
            v.cy = cy + (y - drag.y) / v.k
        } else {
            // The stars cannot be lost out of sight.
            const far = 45
            const keep = (n: number) => Math.min(far, Math.max(-far, n))
            v.cx = keep(cx - (x - drag.x) / v.k)
            v.cy = keep(cy + (y - drag.y) / v.k)
        }
        preset = null
        redraw()
    })
    const release = (e: PointerEvent) => {
        if (!pointers.delete(e.pointerId)) return
        if (pointers.size) {
            // The other finger goes on from here.
            const [[x, y]] = [...pointers.values()] as [Point]
            drag = { x, y, from: { ...(goal ?? view) }, moved: true }
            return
        }
        box.classList.remove("drag")
        if (drag && !drag.moved && e.type === "pointerup") {
            const i = hit(...local(e), pressed)
            if (inside) events.onPlanet(i)
            else if (i !== null) events.onStar(i)
        }
        drag = null
    }
    listen("pointerup", release)
    listen("pointercancel", release)
    listen("pointerleave", () => g && point(null))
    listen("dblclick", (e) => {
        if (!g || inside) return
        // The pointer is captured, so the event itself does not know the name.
        const i = hit(...local(e), pressed)
        if (i === null) return
        e.preventDefault()
        enter(i)
    })
    listen("wheel", (e) => {
        e.preventDefault()
        const [x, y] = local(e)
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1
        // Pinching on a touchpad comes as small steps with Ctrl.
        const speed = e.ctrlKey ? WHEEL * 4 : WHEEL
        zoomAt(Math.exp(-e.deltaY * unit * speed), x, y)
    })
    /** The nearest star in the direction of an arrow key. */
    function toward(dx: number, dy: number) {
        const from = dots[chosen]!.s
        let best: MapStar | null = null
        let least = Infinity
        for (const { s } of dots) {
            const [x, y] = [s.x - from.x, s.y - from.y]
            const along = x * dx + y * dy
            const aside = Math.abs(x * dy - y * dx)
            if (along <= 0 || aside > along * 1.2) continue
            const cost = along + 2 * aside
            if (cost < least) [best, least] = [s, cost]
        }
        if (best) events.onStar(best.index)
    }
    listen("keydown", (e) => {
        if (!g || e.ctrlKey || e.altKey || e.metaKey) return
        const act: Record<string, () => unknown> = {
            "+": () => zoomAt(1.25, W / 2, H / 2),
            "=": () => zoomAt(1.25, W / 2, H / 2),
            "-": () => zoomAt(0.8, W / 2, H / 2),
            "0": () => jump(inside ? "system" : "12"),
        }
        if (inside) act.Escape = () => leave(true)
        else
            Object.assign(act, {
                Enter: () => enter(chosen),
                ArrowLeft: () => toward(-1, 0),
                ArrowRight: () => toward(1, 0),
                ArrowUp: () => toward(0, 1),
                ArrowDown: () => toward(0, -1),
            })
        const fn = act[e.key]
        if (!fn) return
        e.preventDefault()
        fn()
    })

    // ----- size and visibility -----

    function measure() {
        const r = box.getBoundingClientRect()
        if (!r.width || !r.height) return false
        W = r.width
        H = r.height
        middle = [r.left + W / 2, r.top + H / 2]
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`)
        real.resize(W, H)
        taken = null
        return true
    }
    function fit() {
        if (!measure() || !g) return
        layoutSystem()
        if (preset) jump(preset)
        // Drawn right away: a resized canvas is empty.
        dirty = false
        draw()
        wake()
    }
    const sizes = new ResizeObserver(fit)
    sizes.observe(box)
    const seen = new IntersectionObserver((list) => {
        onScreen = list[list.length - 1]!.isIntersecting
        if (onScreen) redraw()
        else moveSky(null)
    })
    seen.observe(box)
    document.addEventListener("visibilitychange", () => redraw(), { signal })
    still.addEventListener("change", () => redraw(), { signal })
    real.onLost = () => {
        if (g) rebuild()
    }

    function rebuild() {
        if (inside) buildSystem()
        else buildGalaxy()
        redraw()
    }

    return {
        /** `same` = the stars are the same, only what is in them changed. */
        setGalaxy(next: MapGalaxy, same: boolean) {
            const first = !g
            g = next
            hover = null
            if (first) measure()
            if (!same) {
                chosen = 0
                planet = null
                before = null
                if (inside) {
                    inside = false
                    taken = null
                    events.onInside(false)
                    preset = "12"
                }
            }
            if (inside) {
                // The names of stars behind it are needed on the way out.
                buildGalaxy()
                buildSystem()
            } else buildGalaxy()
            if (!same) {
                jump(preset ?? "12")
                flashRings(2500)
            } else redraw()
        },
        choose(i: number) {
            if (!g || i === chosen) return
            chosen = i
            planet = null
            if (inside) {
                clock = 0
                buildSystem()
                return jump("system")
            }
            writeNames()
            const { s } = dots[i]!
            const x = Math.abs(s.x - view.cx) * view.k
            const y = Math.abs(s.y - view.cy) * view.k
            if (x > W / 2 || y > H / 2) glide("all")
            redraw()
        },
        choosePlanet(i: number | null) {
            planet = i
            redraw()
        },
        show(m: Range) {
            if (!g) return
            if (m === "system") {
                if (inside) jump(m)
                else enter(chosen)
                return
            }
            if (inside) leave(false)
            glide(m)
        },
        enter: () => !inside && enter(chosen),
        leave: () => leave(true),
        zoom: (f: number) => zoomAt(f, W / 2, H / 2),
        /** Stars that the cards ask for. */
        setMarks(stars: number[]) {
            marked = new Set(stars)
            if (g && !inside) sortNames()
            redraw()
        },
        setLines(on: boolean) {
            withLines = on
            redraw()
        },
        setRare(on: boolean) {
            withRare = on
            if (g && !inside) writeNames()
            redraw()
        },
        /** After another language or font. */
        rewrite() {
            if (g) rebuild()
        },
        dispose() {
            gone.abort()
            sizes.disconnect()
            seen.disconnect()
            cancelAnimationFrame(frameId)
            clearTimeout(ringTimer)
            g = null
            canvas
                ?.getContext("webgl2")
                ?.getExtension("WEBGL_lose_context")
                ?.loseContext()
            moveSky(null)
            box.replaceChildren()
        },
    }
}
