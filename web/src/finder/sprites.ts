// Pictures of stars and planets, rendered once with the dspbp shaders and
// reused as images. The light always comes from the left, where the star is.
import { createReal, planetLook } from "./dspbp/real.js"
import { STARS, StarKind, themeInfo } from "./game"

/** Pictures are bigger than the body: room for the glow around it. */
export const PLANET_PAD = 1.2
export const starPad = (kind: StarKind) => (kind === "blackHole" ? 3 : 4.5)
/** Small pictures get a tighter glow, so that neighbours do not blend. */
export const SMALL_PAD = 2.2

const PLANET_PX = 200
const STAR_PX = 480

const planets = new Map<number, string>()
const stars = new Map<StarKind, string>()
const smallStars = new Map<StarKind, string>()

/** Plain disc for browsers without WebGL 2. */
const round = (color: string, edge: string, pad: number) => {
    const m = 50 * pad
    return `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${2 * m} ${2 * m}"><circle r="48" fill="${color}" stroke="${edge}" stroke-width="4"/></svg>`,
    )}`
}

/** Cuts out the middle of a star picture and fades its edge. */
function tighten(source: HTMLCanvasElement, pad: number) {
    const c = document.createElement("canvas")
    const px = (c.width = c.height = 200)
    const g = c.getContext("2d")!
    const side = (source.width * SMALL_PAD) / pad
    const from = (source.width - side) / 2
    g.drawImage(source, from, from, side, side, 0, 0, px, px)
    const m = px / 2
    const fade = g.createRadialGradient(m, m, 0, m, m, m)
    fade.addColorStop(0.5, "#000")
    fade.addColorStop(1, "transparent")
    g.globalCompositeOperation = "destination-in"
    g.fillStyle = fade
    g.fillRect(0, 0, px, px)
    return c.toDataURL("image/webp", 0.92)
}

function render() {
    const box = document.createElement("div")
    const anchor = document.createElement("i")
    box.append(anchor)
    const real = createReal(box, anchor)
    const canvas = box.querySelector("canvas")
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const paint = (px: number, draw: (size: number) => void) => {
        const size = px / dpr
        real.resize(size, size)
        if (!canvas || !real.begin()) return null
        draw(size)
        return canvas.toDataURL("image/webp", 0.92)
    }
    for (let id = 1; id <= 25; id++) {
        const [base, feat] = themeInfo(id).look
        const url = paint(PLANET_PX, (s) =>
            real.planet(
                s / 2,
                s / 2,
                s / 2 / PLANET_PAD,
                planetLook({ theme: id, base, feat }),
                -s,
                s * 0.1,
                0.6 * id,
            ),
        )
        planets.set(id, url ?? round(base, feat, PLANET_PAD))
    }
    for (const { kind, color } of STARS) {
        const url = paint(STAR_PX, (s) =>
            real.sun(s / 2, s / 2, s / 2 / starPad(kind), kind, color),
        )
        stars.set(kind, url ?? round(color, "#ffffff", starPad(kind)))
        smallStars.set(
            kind,
            url
                ? tighten(canvas!, starPad(kind))
                : round(color, "#ffffff", SMALL_PAD),
        )
    }
    const gl = canvas?.getContext("webgl2")
    gl?.getExtension("WEBGL_lose_context")?.loseContext()
}

const ready = () => {
    if (!planets.size) render()
}
export const planetImage = (theme: number) => {
    ready()
    return planets.get(theme)!
}
export const starImage = (kind: StarKind, small: boolean) => {
    ready()
    return (small ? smallStars : stars).get(kind)!
}
