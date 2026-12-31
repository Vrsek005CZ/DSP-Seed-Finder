// Comparing the found galaxies: what is shown at their systems, and the order.
import {
    batch,
    createEffect,
    createMemo,
    createRoot,
    createSignal,
    on,
} from "solid-js"
import { GROUPS, Group, Sum, compared, piecesOf, timesAverage } from "./average"
import { MapStar, amountText } from "./galaxy"
import {
    KindId,
    PLANET_KINDS,
    RESOURCES,
    ResourceKey,
    resourceInfo,
} from "./game"
import { t } from "./lang"
import { INFINITE, raw, rawList, toggle } from "./model"
import { found, loadSystems, run, systems } from "./search"
import { read, write } from "./storage"

// ---------- what can be compared ----------

export const STAR_FACTS = [
    "luminosity",
    "dyson",
    "distance",
    "planets",
    "giants",
    "inDyson",
    "locked",
    "hives",
] as const
type StarFact = (typeof STAR_FACTS)[number]
/** Several resources together, see `compared`. */
export const SUMS: Sum[] = ["total", "ores", "rare", "gases"]
/** Something about a system that is a number: a fact, how many planets of a type
 *  there are, or how much of a resource or of several. */
export type Attribute = StarFact | Sum | `kind:${KindId}` | `has:${ResourceKey}`
const isSum = (a: Attribute): a is Sum => SUMS.includes(a as Sum)
/** Everything together makes sense only against an average system. */
const isGroup = (a: Attribute): a is Group => isSum(a) && a !== "total"
const ATTRIBUTES: Attribute[] = [
    ...STAR_FACTS,
    ...SUMS,
    ...PLANET_KINDS.map((k) => `kind:${k.id}` as const),
    ...RESOURCES.map((r) => `has:${r.key}` as const),
]

export const kindIn = (a: Attribute) =>
    a.startsWith("kind:") ? (a.slice(5) as KindId) : null
export const resourceIn = (a: Attribute) =>
    a.startsWith("has:") ? (a.slice(4) as ResourceKey) : null

const count = <T>(list: T[], fn: (x: T) => boolean) => list.filter(fn).length
const amountIn = (s: MapStar, key: ResourceKey) =>
    s.has.find(([k]) => k === key)?.[1] ?? 0
/** With infinite resources ores have no amounts, only numbers of veins. */
const resources = () => run()?.query.game.resourceMultiplier ?? 1
const isInfinite = () => resources() === INFINITE
const comparedIn = (s: MapStar, a: Sum) =>
    compared(a, (key) => amountIn(s, key), resources())
const piecesIn = (s: MapStar, a: Group) =>
    piecesOf(a, (key) => amountIn(s, key))
export function valueOf(s: MapStar, a: Attribute): number {
    if (isGroup(a) && !isRelative()) return piecesIn(s, a)
    if (isSum(a)) return comparedIn(s, a)
    const kind = kindIn(a)
    if (kind) return count(s.planets, (p) => p.kind === kind)
    const key = resourceIn(a)
    if (key && !resourceInfo(key).unit)
        // Oceans have no amount, but there can be several.
        return count(s.planets, (p) => p.has.some(([k]) => k === key))
    if (key) return amountIn(s, key)
    switch (a as StarFact) {
        case "planets":
            return s.planets.length
        case "giants":
            return count(s.planets, (p) => p.giant)
        case "locked":
            return count(s.planets, (p) => p.locked)
        case "inDyson":
            return count(s.planets, (p) => p.inDyson)
        case "hives":
            return s.hives
        default:
            return s[a as "luminosity" | "dyson" | "distance"]
    }
}
/** One number for several systems: the best luminosity and sphere, the farthest
 *  distance, and everything else together. */
export function valueOfAll(stars: MapStar[], a: Attribute): number {
    const all = stars.map((s) => valueOf(s, a))
    return a === "luminosity" || a === "dyson" || a === "distance"
        ? Math.max(0, ...all)
        : all.reduce((sum, n) => sum + n, 0)
}
/** The lower, the better. */
const isBurden = (a: Attribute) => a === "distance" || a === "hives"

export const nameOf = (a: Attribute): string => {
    const [kind, key] = [kindIn(a), resourceIn(a)]
    return kind
        ? t().kinds[kind]
        : key
          ? t().resources[key]
          : t().compare.names[a as StarFact | Sum]
}
const twoPlaces = (n: number) =>
    n > 0 && n < 0.005 ? "<0.01" : n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0)
const isAmount = (key: ResourceKey | null): key is ResourceKey =>
    !!key && resourceInfo(key).unit !== null
const times = (key: ResourceKey, n: number) =>
    twoPlaces(timesAverage(key, n, resources()))
const piecesText = (a: Group, n: number) =>
    n ? amountText([GROUPS[a][0]!, n], isInfinite()) : t().galaxy.none
/** Is it a number of pieces, or of something else that has no unit? */
export function isCount(a: Attribute): boolean {
    const key = resourceIn(a) ?? (isGroup(a) && !isRelative() && GROUPS[a][0])
    return !!key && resourceInfo(key).unit !== "/s"
}
export function textOf(a: Attribute, n: number): string {
    if (isGroup(a) && !isRelative()) return piecesText(a, n)
    const key = resourceIn(a)
    if (key && resourceInfo(key).unit)
        return n ? amountText([key, n], isInfinite()) : t().galaxy.none
    if (isSum(a)) return t().compare.times(twoPlaces(n))
    if (a === "luminosity") return t().compare.luminosity(+n.toFixed(3))
    if (a === "dyson") return t().galaxy.au(+n.toFixed(2))
    if (a === "distance") return t().galaxy.lightYears(+n.toFixed(1))
    return String(n)
}
/** As it is written in the results: resources either as amounts, or compared with
 *  an average system. */
export function shownAs(a: Attribute, n: number): string {
    const key = resourceIn(a)
    return isAmount(key) && isRelative()
        ? t().compare.times(times(key, n))
        : textOf(a, n)
}
/** The name and the value of some systems together, and what it is against an
 *  average system. */
export function tipOf(a: Attribute, stars: MapStar[]): string {
    const n = valueOfAll(stars, a)
    const key = resourceIn(a)
    const { timesAverage } = t().compare
    if (isSum(a)) {
        const add = (fn: (s: MapStar) => number) =>
            stars.reduce((sum, s) => sum + fn(s), 0)
        const against = timesAverage(twoPlaces(add((s) => comparedIn(s, a))))
        if (!isGroup(a)) return `${nameOf(a)}: ${against}`
        const pieces = piecesText(
            a,
            add((s) => piecesIn(s, a)),
        )
        const text = a === "ores" ? t().compare.withoutOil(pieces) : pieces
        return `${nameOf(a)}: ${text}, ${against}`
    }
    const text = `${nameOf(a)}: ${textOf(a, n)}`
    return n && isAmount(key) ? `${text}, ${timesAverage(times(key, n))}` : text
}
/** As short as it can be, for a place where there is a lot of them. */
export function shortAmount(key: ResourceKey, n: number): string {
    const { unit } = resourceInfo(key)
    if (!unit) return ""
    if (isRelative()) return t().compare.times(times(key, n))
    if (unit === "ore" && isInfinite()) return String(n)
    return amountText([key, n < 1 ? +n.toFixed(2) : +n.toPrecision(3)], false)
}

// ---------- what is shown ----------

const STORAGE_KEY = "dsp-seed-finder-compare"
/** More finds than this are not for comparing one by one. */
const FEW = 100
/** To sort them, all have to be read; more would take minutes. */
const MOST_READ = 2000
export const isTooMany = () => found().length > MOST_READ

interface Shown {
    /** Resources of every system, when there are few finds and when many. */
    few: boolean
    many: boolean
    /** What is known about the stars and planets. */
    facts: boolean
    /** Shown whatever the finds are sorted by. */
    pinned: Attribute[]
    /** Resources compared with an average system instead of amounts. */
    relative: boolean
}
function readShown(): Shown {
    const from = raw(read(STORAGE_KEY))
    return {
        few: from.few !== false,
        many: from.many === true,
        facts: from.facts === true,
        pinned: ATTRIBUTES.filter((a) =>
            rawList(from.pinned, ATTRIBUTES.length).includes(a),
        ),
        relative: from.relative === true,
    }
}
const [shown, setShownOnly] = createSignal(readShown())
function setShown(change: Partial<Shown>) {
    setShownOnly({ ...shown(), ...change })
    write(STORAGE_KEY, shown())
}
const size = () => (found().length > FEW ? "many" : "few")
export const showsResources = () => shown()[size()]
/** Remembered for so many finds only. */
export const showResources = (on: boolean) => setShown({ [size()]: on })
export const showsFacts = () => shown().facts
export const showFacts = (facts: boolean) => setShown({ facts })
export const isRelative = () => shown().relative
export const showRelative = (relative: boolean) => setShown({ relative })
export const pinned = () => shown().pinned
export function togglePin(a: Attribute) {
    const next = toggle(pinned(), a)
    // Always in the same order.
    setShown({ pinned: ATTRIBUTES.filter((x) => next.includes(x)) })
}
export const unpinAll = () => setShown({ pinned: [] })

// ---------- the order ----------

interface Order {
    by: Attribute | "seed"
    /** The highest first. */
    down: boolean
}
const BY_SEED: Order = { by: "seed", down: false }
const [wanted, setWanted] = createSignal(BY_SEED)
const sorted = createRoot(() =>
    createMemo(() =>
        isTooMany() && wanted().by !== "seed" ? BY_SEED : wanted(),
    ),
)
/** What the finds are sorted by; null = only by seeds. */
export const attribute = (): Attribute | null => {
    const { by } = sorted()
    return by === "seed" ? null : by
}
/** Position of the card whose systems decide; null = all of them. */
const [scope, setScope] = createSignal<number | null>(null)
export { sorted, scope, setScope }

/** Once more by the same thing turns the order around. */
export function sortBy(by: Order["by"]) {
    const { by: old, down } = sorted()
    const usual = by !== "seed" && !isBurden(by)
    setWanted({ by, down: by === old ? !down : usual })
}
/** What is shown because it was chosen or pinned. */
export const chosen = (): Attribute[] => {
    const by = attribute()
    return !by || pinned().includes(by) ? pinned() : [by, ...pinned()]
}
/** The systems of a galaxy that decide; null = they are not known yet. */
export function deciding(seed: number): MapStar[] | null {
    const all = systems[seed]
    if (!all) return null
    const card = scope()
    return card === null ? all.flat() : (all[card] ?? [])
}

/** The finds in the order in which they are shown. */
const [ordered, setOrdered] = createSignal(found())
/** Percent of the finds that have been read for sorting; null = done. */
const [reading, setReading] = createSignal<number | null>(null)
export { ordered, reading }

let turn = 0
async function sort(seeds: number[], { by, down }: Order) {
    const mine = ++turn
    if (by === "seed")
        return batch(() => {
            setReading(null)
            // They are found from the lowest one up.
            setOrdered(down ? seeds.toReversed() : seeds)
        })
    if (seeds.some((n) => !systems[n])) {
        // Until everything is known, nothing jumps around.
        const here = new Set(seeds)
        const before = ordered().filter((n) => here.delete(n))
        setOrdered([...before, ...seeds.filter((n) => here.has(n))])
        let done = 0
        setReading(0)
        await Promise.all(
            seeds.map(async (n) => {
                await loadSystems(n)
                if (mine === turn) setReading((++done / seeds.length) * 100)
            }),
        )
        if (mine !== turn) return
    }
    batch(() => {
        setReading(null)
        setOrdered(
            seeds
                .map(
                    (seed) =>
                        [seed, valueOfAll(deciding(seed) ?? [], by)] as const,
                )
                .sort(([a, x], [b, y]) => (down ? y - x : x - y) || a - b)
                .map(([seed]) => seed),
        )
    })
}
createRoot(() => {
    const cards = () => run()?.key
    createEffect(on(cards, () => setScope(null), { defer: true }))
    createEffect(
        on(
            // Groups are sorted by what is shown.
            [found, sorted, scope, isRelative],
            ([seeds, order]) => void sort(seeds, order),
        ),
    )
})
