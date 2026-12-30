// System cards: what the user asks a seed to contain.
import { batch } from "solid-js"
import { createStore, produce, unwrap } from "solid-js/store"
import {
    GIANT_KINDS,
    RESOURCES,
    ResourceKey,
    StarKind,
    kindOf,
    resourceInfo,
    starInfo,
} from "./game"
import { Scene, needOf } from "./limits"
import { listAnd, listOr, lower, plural, upper, withArticle } from "./words"

/** Wanted resources; the value is the least amount, 0 = any amount will do. */
export type Wanted = Partial<Record<ResourceKey, number>>

export interface Slot {
    id: number
    /** Names of planet types, any of them will do. Empty = any type. */
    kinds: string[]
    wanted: Wanted
    tidal: boolean
    /** Id of the giant this planet orbits, always one on the same card.
     *  null = any orbit will do. */
    around: number | null
}

export interface MoreConditions {
    luminosity: number
    dyson: number
    inDyson: number
    tidal: number
    hives: number | null
}

/** One way to satisfy a card. */
export interface Spec {
    /** Any of these stars will do. Empty = any star. */
    stars: StarKind[]
    minDist: number
    /** null = as far as it gets */
    maxDist: number | null
    wanted: Wanted
    /** Planets in the system: at least this many, or exactly. */
    planets: number
    exactPlanets: boolean
    slots: Slot[]
    more: MoreConditions
}

export interface Card {
    id: number
    start: boolean
    /** How many different systems like this the seed must have. */
    count: number
    /** Alternatives: the card is met by any one of them. */
    variants: Spec[]
}

export interface FinderState {
    cards: Card[]
    card: number | null
    variant: number
    slot: number | null
    starCount: number
    resources: number
}

/** The ruler ends here; the far right end means no limit. */
export const FAR = 50
/** Stars are at least 2 light years apart, so nothing is closer than this. */
export const NEAR = 3
export const MAX_PLANETS = 6

let nextId = 1
const newId = () => nextId++

export const noMore = (): MoreConditions => ({
    luminosity: 0,
    dyson: 0,
    inDyson: 0,
    tidal: 0,
    hives: null,
})
const spec = (s: Partial<Spec> = {}): Spec => ({
    stars: [],
    minDist: 0,
    maxDist: null,
    wanted: {},
    planets: 0,
    exactPlanets: false,
    slots: [],
    more: noMore(),
    ...s,
})
const slot = (s: Partial<Slot> = {}): Slot => ({
    id: newId(),
    kinds: [],
    wanted: {},
    tidal: false,
    around: null,
    ...s,
})
const card = (s: Partial<Spec>, start = false): Card => ({
    id: newId(),
    start,
    count: 1,
    variants: [spec(s)],
})

/** Shown on the first visit, so there is something to click on. */
const example = (): Card[] => [
    card({ slots: [slot({ kinds: ["Lava"], tidal: true })] }, true),
    card({
        stars: ["O"],
        maxDist: 12,
        planets: 4,
        wanted: { Diamond: 0, Fractal: 0 },
        slots: [
            slot({ kinds: ["Gas giant"] }),
            slot({ kinds: ["Lava", "Halitum"], wanted: { Titanium: 0 } }),
        ],
    }),
    card({
        stars: ["neutronStar", "blackHole"],
        maxDist: 25,
        wanted: { Mag: 0 },
    }),
]

/** Older saved cards could ask for things that are now fixed. */
function tidy(c: Card, v: Spec) {
    if (c.start) {
        // Always a G star with 4 planets.
        v.stars = []
        v.planets = 0
        v.exactPlanets = false
    }
    if (v.maxDist !== null) v.maxDist = Math.max(v.maxDist, NEAR)
    // Moons used to orbit "a giant" without saying which one.
    const moons: Slot[] = []
    for (const s of v.slots as (Slot & { moon?: boolean })[]) {
        s.around ??= null
        if (s.moon) moons.push(s)
        delete s.moon
    }
    if (!moons.length) return
    if (!v.slots.some((s) => isGiant(s) && !moons.includes(s)))
        v.slots.push(newGiant())
    const hosts = v.slots.filter((s) => isGiant(s) && !moons.includes(s))
    moons.forEach((m, i) => (m.around = hosts[i % hosts.length]!.id))
    if (v.planets) v.planets = Math.max(v.planets, v.slots.length)
}

const STORAGE_KEY = "dsp-seed-finder-cards"

function load(): FinderState {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")
        if (saved?.version === 1) {
            const s = saved.state as FinderState
            const ids = s.cards.flatMap((c) => [
                c.id,
                ...c.variants.flatMap((v) => v.slots.map((p) => p.id)),
            ])
            nextId = Math.max(0, ...ids) + 1
            for (const c of s.cards) for (const v of c.variants) tidy(c, v)
            return s
        }
    } catch {
        // Unreadable or blocked storage: start with the example.
    }
    const cards = example()
    return {
        cards,
        card: cards[1]!.id,
        variant: 0,
        slot: null,
        starCount: 64,
        resources: 1,
    }
}

export const [state, setState] = createStore<FinderState>(load())

export function save() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ version: 1, state: unwrap(state) }),
        )
    } catch {
        // Not saved; the page still works.
    }
}

// ---------- reading ----------

export const currentCard = () => state.cards.find((c) => c.id === state.card)
export const currentSpec = () => currentCard()?.variants[state.variant]
export const currentSlot = () =>
    currentSpec()?.slots.find((s) => s.id === state.slot)
export function isGiant(s: Slot) {
    return s.kinds.length > 0 && s.kinds.every((k) => kindOf(k).giant)
}
export const giantsOf = (v: Spec) => v.slots.filter(isGiant)
export const moonsOf = (v: Spec, giant: number) =>
    v.slots.filter((s) => s.around === giant)
export const wantedKeys = (w: Wanted) =>
    RESOURCES.filter((r) => w[r.key] !== undefined).map((r) => r.key)

/** A resource the system has because planets on the card must have it. */
export interface Given {
    /** All of them together have at least this much. */
    least: number
    planets: Slot[]
}
export function givenBy(v: Spec, key: ResourceKey): Given | null {
    const planets = v.slots.filter((s) => s.wanted[key] !== undefined)
    return planets.length
        ? {
              least: planets.reduce((sum, s) => sum + s.wanted[key]!, 0),
              planets,
          }
        : null
}

/** The card and what the other cards leave for it. With `earlier`, only the
 *  cards above it count: then the lower of two rivals is the wrong one. */
export function sceneOf(card: Card, earlier = false): Scene {
    const i = state.cards.findIndex((c) => c.id === card.id)
    return {
        card,
        others: state.cards
            .filter((c, j) => c.id !== card.id && (!earlier || j < i))
            .map(needOf),
        starCount: state.starCount,
    }
}
/** Planets the system has or must have; the starting system always has 4. */
export const planetTotal = (c: Card, v: Spec) => (c.start ? 4 : v.planets)

// ---------- editing ----------

const editCard = (fn: (c: Card) => void) =>
    setState(
        "cards",
        (c) => c.id === state.card,
        produce((c) => fn(c)),
    )
export const editSpec = (fn: (s: Spec) => void) =>
    editCard((c) => fn(c.variants[state.variant]!))
export const editSlot = (fn: (s: Slot) => void) =>
    editSpec((s) => {
        const found = s.slots.find((p) => p.id === state.slot)
        if (found) fn(found)
    })

export const openCard = (id: number, variant = 0) =>
    setState({ card: id, variant, slot: null })

export function addCard(s: Partial<Spec>, start = false) {
    const c = card(s, start)
    setState("cards", (cards) => (start ? [c, ...cards] : [...cards, c]))
    openCard(c.id)
}
export function removeCard(id: number) {
    const i = state.cards.findIndex((c) => c.id === id)
    const next = state.cards[i + 1] ?? state.cards[i - 1]
    // Together: nothing may look at the card once it is gone.
    batch(() => {
        if (state.card === id)
            setState({ card: next?.id ?? null, variant: 0, slot: null })
        setState("cards", (cards) => cards.filter((c) => c.id !== id))
    })
}
/** A copy gets ids of its own, and its moons follow their giants. */
function renew(v: Spec) {
    const ids = new Map(v.slots.map((p) => [p.id, newId()]))
    for (const p of v.slots) {
        p.id = ids.get(p.id)!
        if (p.around !== null) p.around = ids.get(p.around) ?? null
    }
}
export function copyCard(id: number) {
    const source = state.cards.find((c) => c.id === id)!
    const copy = structuredClone(unwrap(source)) as Card
    copy.id = newId()
    copy.variants.forEach(renew)
    setState("cards", (cards) => [...cards, copy])
    openCard(copy.id)
}
export const clearCards = () =>
    setState({ cards: [], card: null, variant: 0, slot: null })

export const newSlot = (s: Partial<Slot> = {}) => slot(s)
export function newGiant(s: Partial<Slot> = {}) {
    return slot({ kinds: [...GIANT_KINDS], ...s })
}
/** The card with one more planet. */
export const withSlot = (v: Spec, s: Slot): Spec => ({
    ...v,
    slots: [...v.slots, s],
    planets: v.planets && Math.max(v.planets, v.slots.length + 1),
})

/** The card with a planet moved around another giant. */
export const withOrbit = (
    v: Spec,
    id: number,
    around: number | null,
): Spec => ({
    ...v,
    slots: v.slots.map((p) => (p.id === id ? { ...p, around } : p)),
})

export const setCount = (n: number) => editCard((c) => (c.count = n))

export function addVariant() {
    const base = structuredClone(unwrap(currentSpec()!)) as Spec
    renew(base)
    editCard((c) => c.variants.push(base))
    setState({ variant: currentCard()!.variants.length - 1, slot: null })
}
export function removeVariant(i: number) {
    batch(() => {
        editCard((c) => c.variants.splice(i, 1))
        setState({ variant: 0, slot: null })
    })
}

export function addSlot(s: Partial<Slot> = {}) {
    const p = slot(s)
    editSpec((v) => Object.assign(v, withSlot(v, p)))
    setState("slot", p.id)
}
export const addMoon = (giant: number) => addSlot({ around: giant })
/** A giant takes its moons with it. */
export function removeSlot(id: number) {
    editSpec(
        (v) =>
            (v.slots = v.slots.filter((p) => p.id !== id && p.around !== id)),
    )
    setState("slot", null)
}
export const setOrbit = (around: number | null) =>
    editSlot((s) => (s.around = around))
export function orbitNewGiant() {
    const giant = newGiant()
    editSpec((v) =>
        Object.assign(v, withOrbit(withSlot(v, giant), state.slot!, giant.id)),
    )
}
/** Types of the open planet; one with moons stays a giant. */
export const setKinds = (change: (kinds: string[]) => string[]) =>
    editSpec((v) => {
        const s = v.slots.find((p) => p.id === state.slot)!
        const kinds = change(s.kinds)
        s.kinds =
            kinds.length || !moonsOf(v, s.id).length ? kinds : [...GIANT_KINDS]
    })

export const toggle = <T>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

export function toggleWanted(w: Wanted, key: ResourceKey) {
    if (w[key] === undefined) w[key] = 0
    else delete w[key]
}

// ---------- in words ----------

export function formatAmount(n: number, unit: "ore" | "/s" | null): string {
    if (unit === "/s") return `${+n.toFixed(2)}/s`
    if (n >= 1e9) return `${+(n / 1e9).toFixed(2)}B`
    if (n >= 1e6) return `${+(n / 1e6).toFixed(2)}M`
    if (n >= 1e3) return `${+(n / 1e3).toFixed(1)}k`
    return String(n)
}
/** Reads "1.5M", "800k", "2 000 000" or "0,5"; null if it is not a number. */
export function parseAmount(text: string): number | null {
    const m = /^([\d.]+)([kmb]?)(?:\/s)?$/i.exec(
        text.replace(/\s/g, "").replace(",", "."),
    )
    if (!m) return null
    const n = Number(m[1])
    const by = { "": 1, k: 1e3, m: 1e6, b: 1e9 }[m[2]!.toLowerCase()]!
    return Number.isFinite(n) ? n * by : null
}

export const isAnyGiant = (s: Slot) =>
    isGiant(s) && s.kinds.length === GIANT_KINDS.length
export const slotName = (s: Slot) =>
    isAnyGiant(s)
        ? "Any giant"
        : s.kinds.length
          ? listOr(s.kinds)
          : s.around === null
            ? "Any planet"
            : "Any moon"
/** Name of a planet on its card: giants that share a name are numbered. */
export function nameOn(v: Spec, s: Slot) {
    const name = slotName(s)
    const same = isGiant(s)
        ? giantsOf(v).filter((g) => slotName(g) === name)
        : []
    return same.length > 1
        ? `${name} ${same.findIndex((g) => g.id === s.id) + 1}`
        : name
}

const starName = (v: Spec) => {
    if (!v.stars.length) return "Any system"
    return listOr(
        v.stars.map((s, i) => {
            const n = starInfo(s).name
            return i ? lower(n) : n
        }),
    )
}
export const cardTitle = (c: Card, v: Spec = c.variants[0]!) =>
    c.start ? "Starting system" : starName(v)

export const distText = (v: Spec) => {
    if (v.maxDist === null)
        return v.minDist ? `over ${v.minDist} ly away` : "any distance"
    return v.minDist
        ? `${v.minDist}–${v.maxDist} ly away`
        : `within ${v.maxDist} ly`
}

const wantedText = (w: Wanted) =>
    listAnd(
        wantedKeys(w).map((k) => {
            const r = resourceInfo(k)
            const n = w[k]!
            const name = r.name.toLowerCase()
            if (!n) return name
            return r.unit === "/s"
                ? `${formatAmount(n, r.unit)} of ${name}`
                : `${formatAmount(n, r.unit)} ${name}`
        }),
    )

/** A planet without any wish. */
const isPlain = (s: Slot) =>
    !s.kinds.length && !s.tidal && !wantedKeys(s.wanted).length
/** Says the same thing only once: "a gas giant (2×)" */
const eachOnce = (texts: string[]) =>
    [...new Set(texts)].map((text) => {
        const n = texts.filter((t) => t === text).length
        return n > 1 ? `${text} (${n}×)` : text
    })
function moonsText(v: Spec, giant: Slot): string {
    const moons = moonsOf(v, giant.id)
    const plain = moons.filter(isPlain).length
    const texts = eachOnce(
        moons.filter((m) => !isPlain(m)).map((m) => slotText(v, m)),
    )
    if (plain)
        texts.push(
            texts.length
                ? plain > 1
                    ? `${plain} other planets`
                    : "another planet"
                : plain > 1
                  ? `${plain} planets`
                  : "a planet",
        )
    return texts.length ? ` orbited by ${listAnd(texts)}` : ""
}
function slotText(v: Spec, s: Slot): string {
    const noun = !s.kinds.length
        ? "planet"
        : isAnyGiant(s)
          ? "giant planet"
          : isGiant(s)
            ? listOr(s.kinds.map(lower))
            : `${listOr(s.kinds.map((k) => (kindOf(k).giant ? lower(k) : k)))} planet`
    const on = wantedText(s.wanted)
    return `${withArticle(`${s.tidal ? "tidally locked " : ""}${noun}`)}${on ? ` with ${on}` : ""}${moonsText(v, s)}`
}

export function sentence(c: Card, v: Spec): string {
    const parts: string[] = []
    if (c.start) {
        parts.push("The starting system")
    } else {
        const what = v.stars.length
            ? c.count > 1
                ? lower(starName(v))
                : withArticle(lower(starName(v)))
            : c.count > 1
              ? "systems"
              : "a system"
        const head =
            c.count > 1 ? `${c.count} different systems: ${what}` : what
        parts.push(
            `${upper(head)} ${
                v.maxDist === null
                    ? v.minDist
                        ? `more than ${v.minDist} ly from the start`
                        : "at any distance from the start"
                    : v.minDist
                      ? `${v.minDist} to ${v.maxDist} ly from the start`
                      : `within ${v.maxDist} ly of the start`
            }`,
        )
    }
    // A planet without any wish only adds to the count.
    const own = v.slots.filter((s) => s.around === null)
    const planets = v.planets || (own.some(isPlain) ? v.slots.length : 0)
    if (planets)
        parts.push(
            `${v.exactPlanets ? "exactly" : "at least"} ${plural(planets, "planet")}`,
        )
    // What the planets bring anyway is said with the planets.
    const extra = Object.entries(v.wanted).filter(
        ([k, n]) => n > (givenBy(v, k as ResourceKey)?.least ?? -1),
    )
    const w = wantedText(Object.fromEntries(extra))
    if (w) parts.push(`${w} somewhere in it`)
    parts.push(
        ...eachOnce(own.filter((s) => !isPlain(s)).map((s) => slotText(v, s))),
    )
    const m = v.more
    if (m.luminosity) parts.push(`luminosity of at least ${m.luminosity}`)
    if (m.dyson) parts.push(`room for a Dyson sphere of ${m.dyson} AU`)
    if (m.inDyson)
        parts.push(`${plural(m.inDyson, "planet")} inside the Dyson sphere`)
    if (m.tidal) parts.push(`${plural(m.tidal, "tidally locked planet")}`)
    if (m.hives !== null)
        parts.push(
            m.hives
                ? `at most ${plural(m.hives, "Dark Fog hive")}`
                : "no Dark Fog hives",
        )
    return `${parts.join("; ")}.`
}
