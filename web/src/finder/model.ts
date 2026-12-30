// System cards: what the user asks a seed to contain.
import { createStore, produce, unwrap } from "solid-js/store"
import {
    PLANET_KINDS,
    PlanetKind,
    RESOURCES,
    ResourceKey,
    StarKind,
    possibleKinds,
    possibleResources,
    resourceInfo,
    starInfo,
} from "./game"

/** Wanted resources; the value is the least amount, 0 = any amount will do. */
export type Wanted = Partial<Record<ResourceKey, number>>

export interface Slot {
    id: number
    /** Names of planet types, any of them will do. Empty = any type. */
    kinds: string[]
    wanted: Wanted
    tidal: boolean
    moon: boolean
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
    moon: false,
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
            slot({ kinds: ["Lava", "Gobi"], wanted: { Titanium: 0 } }),
        ],
    }),
    card({
        stars: ["neutronStar", "blackHole"],
        maxDist: 25,
        wanted: { Mag: 0 },
    }),
]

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
export const kindOf = (name: string): PlanetKind =>
    PLANET_KINDS.find((k) => k.name === name)!
export const isGiant = (s: Slot) =>
    s.kinds.length > 0 && s.kinds.every((k) => kindOf(k).giant)
export const wantedKeys = (w: Wanted) =>
    RESOURCES.filter((r) => w[r.key] !== undefined).map((r) => r.key)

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
    setState("cards", (cards) => cards.filter((c) => c.id !== id))
    if (state.card === id)
        setState({ card: next?.id ?? null, variant: 0, slot: null })
}
export function copyCard(id: number) {
    const source = state.cards.find((c) => c.id === id)!
    const copy = structuredClone(unwrap(source)) as Card
    copy.id = newId()
    for (const v of copy.variants) for (const p of v.slots) p.id = newId()
    setState("cards", (cards) => [...cards, copy])
    openCard(copy.id)
}
export const clearCards = () =>
    setState({ cards: [], card: null, variant: 0, slot: null })

export const setCount = (n: number) => editCard((c) => (c.count = n))

export function addVariant() {
    const base = structuredClone(unwrap(currentSpec()!)) as Spec
    for (const p of base.slots) p.id = newId()
    editCard((c) => c.variants.push(base))
    setState({ variant: currentCard()!.variants.length - 1, slot: null })
}
export function removeVariant(i: number) {
    editCard((c) => c.variants.splice(i, 1))
    setState({ variant: 0, slot: null })
}

export function addSlot(s: Partial<Slot> = {}) {
    if (currentSpec()!.slots.length >= MAX_PLANETS) return
    const p = slot(s)
    editSpec((v) => {
        v.slots.push(p)
        if (v.planets && v.planets < v.slots.length) v.planets = v.slots.length
    })
    setState("slot", p.id)
}
export function removeSlot(id: number) {
    editSpec((v) => (v.slots = v.slots.filter((p) => p.id !== id)))
    setState("slot", null)
}

export const toggle = <T>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

export function toggleWanted(w: Wanted, key: ResourceKey) {
    if (w[key] === undefined) w[key] = 0
    else delete w[key]
}

// ---------- what cannot happen in the game ----------

const listOr = (names: string[]) =>
    names.length < 2
        ? (names[0] ?? "")
        : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`
const listAnd = (names: string[]) =>
    names.length < 2
        ? (names[0] ?? "")
        : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
/** "Neutron star" inside a sentence; "O star" keeps its letter. */
const lower = (name: string) =>
    name[1] === " " ? name : name[0]!.toLowerCase() + name.slice(1)

/** Resources that can be on this planet; null slot = anywhere in the system. */
export function allowedResources(
    c: Card,
    v: Spec,
    s: Slot | null,
): Set<ResourceKey> {
    return possibleResources(s ? s.kinds.map(kindOf) : [], v.stars, c.start)
}

/** Reasons why no seed can ever satisfy this variant. */
export function problems(c: Card, v: Spec): string[] {
    const out: string[] = []
    const kinds = possibleKinds(c.start)
    const all = allowedResources(c, v, null)
    const starText = v.stars.length
        ? listOr(v.stars.map((s) => lower(starInfo(s).name)))
        : ""
    for (const key of wantedKeys(v.wanted))
        if (!all.has(key))
            out.push(
                key === "Mag"
                    ? "Unipolar magnets exist only around neutron stars and black holes."
                    : `${resourceInfo(key).name} never occurs in the starting system.`,
            )
    for (const s of v.slots) {
        const name = slotName(s)
        const possible = s.kinds.filter((k) => kinds.some((x) => x.name === k))
        if (s.kinds.length && !possible.length)
            out.push(
                c.start
                    ? `${name} never occurs in the starting system.`
                    : `${name} occurs only in the starting system.`,
            )
        else {
            const here = allowedResources(c, v, s)
            for (const key of wantedKeys(s.wanted))
                if (!here.has(key))
                    out.push(
                        `${resourceInfo(key).name} never occurs on ${s.kinds.length ? name : "a planet"}${key === "Mag" && starText ? ` around ${starText}` : ""}.`,
                    )
            if (s.moon && isGiant(s))
                out.push(`${name} cannot orbit another giant.`)
        }
    }
    return [...new Set(out)]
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

export const slotName = (s: Slot) =>
    s.kinds.length ? listOr(s.kinds) : "Any planet"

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

const withArticle = (s: string) =>
    `${/^[aeio]/i.test(s) || /^[FM] /.test(s) ? "an" : "a"} ${s}`

function slotText(s: Slot): string {
    const noun = !s.kinds.length
        ? "planet"
        : isGiant(s)
          ? listOr(s.kinds.map(lower))
          : `${listOr(s.kinds.map((k) => (kindOf(k).giant ? lower(k) : k)))} planet`
    const on = wantedText(s.wanted)
    return `${withArticle(`${s.tidal ? "tidally locked " : ""}${noun}`)}${s.moon ? " orbiting a giant" : ""}${on ? ` with ${on}` : ""}`
}

export function sentence(c: Card, v: Spec): string {
    const parts: string[] = []
    if (c.start) {
        parts.push(
            v.stars.length
                ? `The starting system around ${withArticle(lower(starName(v)))}`
                : "The starting system",
        )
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
            `${head[0]!.toUpperCase()}${head.slice(1)} ${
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
    const isPlain = (s: Slot) =>
        !s.kinds.length && !s.tidal && !s.moon && !wantedKeys(s.wanted).length
    const planets = v.planets || (v.slots.some(isPlain) ? v.slots.length : 0)
    if (planets)
        parts.push(
            `${v.exactPlanets ? "exactly" : "at least"} ${planets} planet${planets > 1 ? "s" : ""}`,
        )
    const w = wantedText(v.wanted)
    if (w) parts.push(`${w} somewhere in it`)
    for (const s of v.slots) if (!isPlain(s)) parts.push(slotText(s))
    const m = v.more
    if (m.luminosity) parts.push(`luminosity of at least ${m.luminosity}`)
    if (m.dyson) parts.push(`room for a Dyson sphere of ${m.dyson} AU`)
    if (m.inDyson)
        parts.push(
            `${m.inDyson} planet${m.inDyson > 1 ? "s" : ""} inside the Dyson sphere`,
        )
    if (m.tidal)
        parts.push(`${m.tidal} tidally locked planet${m.tidal > 1 ? "s" : ""}`)
    if (m.hives !== null)
        parts.push(
            m.hives
                ? `at most ${m.hives} Dark Fog hive${m.hives > 1 ? "s" : ""}`
                : "no Dark Fog hives",
        )
    return `${parts.join("; ")}.`
}
