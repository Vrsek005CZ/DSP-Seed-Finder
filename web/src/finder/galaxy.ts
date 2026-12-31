// One generated galaxy: what is in it and what is chosen on its map.
import { batch, createSignal } from "solid-js"
import { makeAsker } from "./asker"
import type { CardMatch, Query } from "./core"
import {
    KindId,
    PLANET_KINDS,
    RESOURCES,
    ResourceKey,
    StarKind,
    resourceInfo,
} from "./game"
import { t } from "./lang"
import { RESOURCE_RATES, STAR_COUNTS, formatAmount } from "./model"

/** Amounts by resource in the usual order; an ocean has 0. */
export type Amount = [key: ResourceKey, amount: number]

export interface MapPlanet {
    index: number
    /** The number in its name in the game. */
    numeral: string
    theme: number
    kind: KindId
    giant: boolean
    /** Index of the giant that it orbits; null = it orbits the star. */
    around: number | null
    orbit: number
    /** Seconds for one trip around. */
    period: number
    locked: boolean
    /** Inside the largest Dyson sphere. */
    inDyson: boolean
    has: Amount[]
}
export interface MapStar {
    index: number
    name: string
    kind: StarKind
    luminosity: number
    radius: number
    /** Largest Dyson sphere, AU. */
    dyson: number
    /** Dark Fog hives at the start of a game. */
    hives: number
    /** Light years from the start. */
    distance: number
    position: Position
    /** Place on the map, light years: seen from above, but as far from the
     *  start as it really is. */
    x: number
    y: number
    planets: MapPlanet[]
    /** All planets together. */
    has: Amount[]
    rare: ResourceKey[]
}
export interface MapGalaxy {
    seed: number
    starCount: number
    resources: number
    stars: MapStar[]
}

/** `infinite` = ores have no amounts, only numbers of veins. */
export function amountText([key, n]: Amount, infinite: boolean) {
    const { unit } = resourceInfo(key)
    if (unit === null) return t().galaxy.ocean
    return unit === "ore" && infinite
        ? t().galaxy.veins(n)
        : formatAmount(n, unit)
}

// ---------- from the core ----------

const NUMERALS = ["I", "II", "III", "IV", "V", "VI"]
const METERS_PER_AU = 40000
/** Crude oil per second from the amount in a seep. */
const OIL_RATE = 4e-5
const GASES: Record<number, ResourceKey> = {
    1011: "GasFireice",
    1120: "GasHydrogen",
    1121: "GasDeuterium",
}
const OCEANS: Record<number, ResourceKey> = { 1000: "Water", 1116: "Sulfur" }
const GIANT_STARS: Record<string, StarKind> = {
    M: "redGiant",
    K: "redGiant",
    G: "yellowGiant",
    F: "yellowGiant",
    A: "whiteGiant",
    B: "blueGiant",
    O: "blueGiant",
}
const REMNANTS: Record<string, StarKind> = {
    WhiteDwarf: "whiteDwarf",
    NeutronStar: "neutronStar",
    BlackHole: "blackHole",
}

export const starKind = (s: Pick<Star, "type" | "spectr">): StarKind =>
    REMNANTS[s.type] ??
    (s.type === ("GiantStar" as Star["type"])
        ? GIANT_STARS[s.spectr]!
        : (s.spectr as unknown as StarKind))

const inOrder = (has: Map<ResourceKey, number>): Amount[] =>
    RESOURCES.filter((r) => has.has(r.key)).map((r) => [r.key, has.get(r.key)!])

function readPlanet(p: Planet, star: Star): MapPlanet {
    const has = new Map<ResourceKey, number>()
    if ("actualVeins" in p)
        for (const v of p.actualVeins) {
            const key = v.veinType as unknown as ResourceKey
            has.set(key, key === "Oil" ? v.amount * OIL_RATE : v.amount)
        }
    for (const [id, rate] of p.gases) has.set(GASES[id]!, rate)
    const ocean = OCEANS[p.theme.waterItemId]
    if (ocean) has.set(ocean, 0)
    const kind = PLANET_KINDS.find((k) => k.themes.includes(p.theme.id))!
    /** A moon is as far from the star as its giant. */
    const { orbitRadius } =
        star.planets.find((g) => g.index === p.orbitAround) ?? p
    return {
        index: p.index,
        numeral: NUMERALS[p.index]!,
        theme: p.theme.id,
        kind: kind.id,
        giant: kind.giant,
        around: p.orbitAround,
        orbit: p.orbitIndex,
        period: p.orbitalPeriod,
        locked: p.orbitalPeriod === p.rotationPeriod,
        inDyson: Math.fround(orbitRadius * METERS_PER_AU) < star.dysonRadius,
        has: inOrder(has),
    }
}

export function readStar(s: Star): MapStar {
    const [x, y, z] = s.position
    const distance = Math.hypot(x, y, z)
    const flat = Math.hypot(x, z)
    const stretch = flat > 1e-9 ? distance / flat : 0
    const planets = s.planets.map((p) => readPlanet(p, s))
    const sum = new Map<ResourceKey, number>()
    for (const p of planets)
        for (const [key, n] of p.has) sum.set(key, (sum.get(key) ?? 0) + n)
    const has = inOrder(sum)
    return {
        index: s.index,
        name: s.name,
        kind: starKind(s),
        luminosity: s.luminosity,
        radius: s.radius,
        dyson: s.dysonRadius / METERS_PER_AU,
        hives: s.initialHiveCount,
        distance,
        position: s.position,
        x: x * stretch,
        y: z * stretch,
        planets,
        has,
        rare: has
            .map(([key]) => key)
            .filter(
                (key) => resourceInfo(key).group === "rare" || key === "Sulfur",
            ),
    }
}

export const readGalaxy = (g: Galaxy, wish: Wish): MapGalaxy => ({
    seed: wish.seed,
    starCount: wish.starCount,
    resources: wish.resources,
    stars: g.stars.map(readStar),
})

// ---------- generating ----------

export interface Wish {
    seed: number
    starCount: number
    resources: number
}

const [galaxy, setGalaxy] = createSignal<MapGalaxy | null>(null)
const [busy, setBusy] = createSignal(false)
const [failed, setFailed] = createSignal(false)
/** Index of the chosen star. */
const [star, setStar] = createSignal(0)
/** Index of the chosen planet of that star. */
const [planet, setPlanet] = createSignal<number | null>(null)
/** The map shows the inside of the chosen system. */
const [inside, setInside] = createSignal(false)
export { galaxy, busy, failed, star, planet, setPlanet, inside, setInside }

export const chosenStar = () => galaxy()?.stars[star()]

export function choose(i: number) {
    if (i === star()) return
    batch(() => {
        setStar(i)
        setPlanet(null)
    })
}

const ask = makeAsker()
let waiting: Wish | null = null

function show(g: MapGalaxy) {
    const old = galaxy()
    batch(() => {
        // Only the resources changed: these are the same stars.
        if (old?.seed !== g.seed || old.starCount !== g.starCount) {
            setStar(0)
            setPlanet(null)
        }
        setGalaxy(g)
        setFailed(false)
    })
}

async function work() {
    setBusy(true)
    let wish: Wish
    let raw: Galaxy | null
    do {
        wish = waiting!
        waiting = null
        raw = await ask<Galaxy>({ type: "galaxy", ...wish })
        // Only the last wish matters.
    } while (waiting)
    setBusy(false)
    if (raw) show(readGalaxy(raw, wish))
    else setFailed(true)
}

/** Nothing happens if that galaxy is already here. */
export function generateGalaxy(wish: Wish) {
    const g = galaxy()
    if (
        g?.seed === wish.seed &&
        g.starCount === wish.starCount &&
        g.resources === wish.resources
    ) {
        waiting = null
        setFailed(false)
        return
    }
    waiting = wish
    if (!busy()) work()
}

// ---------- the cards in this galaxy ----------

/** For each card the stars that are what it asks for; null = not known yet. */
const [matches, setMatches] = createSignal<CardMatch[] | null>(null)
export { matches }
let lastMatch = 0

export async function matchCards(g: MapGalaxy, query: Query) {
    const mine = ++lastMatch
    setMatches(null)
    if (!query.cards.length) return
    const found = await ask<CardMatch[]>({ type: "match", seed: g.seed, query })
    if (mine === lastMatch) setMatches(found)
}

// ---------- the seed ----------

export const MAX_SEED = 99_999_999
const STORAGE_KEY = "dsp-seed-finder-seed"
const FIRST_SEED = 57106829

function savedSeed(): number {
    try {
        const seed = readSeed(localStorage.getItem(STORAGE_KEY) ?? "")
        return seed?.seed ?? FIRST_SEED
    } catch {
        return FIRST_SEED
    }
}

/** Reads "57106829", "57 106 829" and "57106829-64-1" (stars and resources
 *  behind the seed, as in links to dspbp.com); null if it is not a seed. */
export function readSeed(
    text: string,
): { seed: number; starCount?: number; resources?: number } | null {
    const [seed, stars, rate, ...rest] = text
        .normalize("NFKC")
        .replace(/[\s,]/g, "")
        .replace(/^.*#/, "")
        .split("-")
    if (!seed || !/^\d{1,8}$/.test(seed) || rest.length) return null
    return {
        seed: Number(seed),
        starCount: STAR_COUNTS.find((n) => String(n) === stars),
        resources: RESOURCE_RATES.find((n) => String(n) === rate),
    }
}

const [seed, setSeedOnly] = createSignal(savedSeed())
export { seed }
export function setSeed(n: number) {
    setSeedOnly(n)
    try {
        localStorage.setItem(STORAGE_KEY, String(n))
    } catch {
        // It is only a convenience.
    }
}
export const randomSeed = () =>
    setSeed(Math.floor(Math.random() * (MAX_SEED + 1)))
