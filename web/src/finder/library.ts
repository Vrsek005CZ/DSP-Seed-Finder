// Saved systems and galaxies: kept in this browser, exported to files and read
// back from them.
import { createSignal } from "solid-js"
import { unwrap } from "solid-js/store"
import {
    Card,
    FinderState,
    NAME_LENGTH,
    Setup,
    cardTitle,
    clearCards,
    distText,
    putCard,
    raw,
    rawList,
    readCard,
    readName,
    readSetup,
    renew,
    setState,
    state,
    whyNoCard,
    whyNoStart,
} from "./model"
import { needOf } from "./limits"
import { listAnd, plural } from "./words"

/** A card without what matters only on the page. */
export type PackedCard = Pick<Card, "start" | "count" | "variants">
export interface SavedSystem {
    name: string
    card: PackedCard
}
export interface SavedGalaxy {
    name: string
    starCount: number
    resources: number
    cards: PackedCard[]
}
export interface Library {
    galaxies: SavedGalaxy[]
    systems: SavedSystem[]
}
export type Section = keyof Library

/** The same card always packs to the same thing, whatever its ids were. */
function pack(c: Card): PackedCard {
    const { start, count, variants } = readCard(unwrap(c))!
    for (const v of variants) {
        let n = 0
        renew(v, () => ++n)
    }
    return { start, count, variants }
}
const packAll = (name: string, s: Setup): SavedGalaxy => ({
    name,
    starCount: s.starCount,
    resources: s.resources,
    cards: s.cards.map(pack),
})
/** For showing it; it is not on the page yet. */
export const asCard = (c: PackedCard): Card => ({ ...c, id: 0, savedAs: "" })

// ---------- names ----------

export const sameName = (a: string, b: string) =>
    a.toLowerCase() === b.toLowerCase()
export const isTaken = (section: Section, name: string) =>
    library()[section].some((e) => sameName(e.name, name))
/** "O star", "O star 2", "O star 3" */
function freeName(name: string, list: { name: string }[]): string {
    for (let n = 1; ; n++) {
        const end = n > 1 ? ` ${n}` : ""
        const next = readName(name.slice(0, NAME_LENGTH - end.length)) + end
        if (!list.some((e) => sameName(e.name, next))) return next
    }
}
/** Offered when something is saved. */
export const nameForSystem = (c: Card) =>
    c.savedAs ||
    freeName(
        c.start
            ? cardTitle(c)
            : `${c.count > 1 ? `${c.count}× ` : ""}${cardTitle(c)}, ${distText(c.variants[0]!)}`,
        library().systems,
    )
export const nameForGalaxy = () =>
    state.savedAs || freeName("My galaxy", library().galaxies)

// ---------- storage ----------

const STORAGE_KEY = "dsp-seed-finder-library"
const APP = "dsp-seed-finder"
const VERSION = 1

/** Adds an entry; false when the very same one is already there. */
function put<S extends Section>(
    lib: Library,
    section: S,
    entry: Library[S][number],
): boolean {
    const list = lib[section] as { name: string }[]
    const same = list.find((e) => sameName(e.name, entry.name))
    if (
        same &&
        JSON.stringify({ ...same, name: "" }) ===
            JSON.stringify({ ...entry, name: "" })
    )
        return false
    list.push(same ? { ...entry, name: freeName(entry.name, list) } : entry)
    return true
}
/** Adds everything readable from a file or the storage to a library. */
function putAll(lib: Library, x: unknown) {
    const from = raw(x)
    const count = { galaxies: 0, systems: 0, known: 0, unreadable: 0 }
    const add = <S extends Section>(
        section: S,
        read: (x: unknown, name: string) => Library[S][number] | null,
    ) => {
        for (const x of rawList(from[section], 100_000)) {
            const name = readName(raw(x).name)
            const entry = name ? read(x, name) : null
            if (!entry) count.unreadable++
            else if (put(lib, section, entry)) count[section]++
            else count.known++
        }
    }
    add("galaxies", (x, name) => {
        const setup = readSetup(x)
        return setup.cards.length ? packAll(name, setup) : null
    })
    add("systems", (x, name) => {
        const card = readCard(raw(x).card)
        return card && { name, card: pack(card) }
    })
    return count
}

function readLibrary(): Library {
    const lib: Library = { galaxies: [], systems: [] }
    try {
        putAll(lib, JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"))
    } catch {
        // Unreadable or blocked storage: nothing is saved.
    }
    return lib
}
const [library, setLibrary] = createSignal(readLibrary())
export { library }
// Another tab of this page saved something.
addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) setLibrary(readLibrary())
})

const toText = (lib: Library, indent?: number) =>
    JSON.stringify({ app: APP, version: VERSION, ...lib }, null, indent)
function write(lib: Library): boolean {
    try {
        localStorage.setItem(STORAGE_KEY, toText(lib))
    } catch {
        tell("This browser did not let the page save it.", { bad: true })
        return false
    }
    setLibrary(lib)
    return true
}
/** Changes what is saved now, not what this tab read some time ago. */
function change(fn: (lib: Library) => void, done: string): boolean {
    const before = readLibrary()
    const lib = readLibrary()
    fn(lib)
    if (!write(lib)) return false
    tell(done, { undo: () => write(before) })
    return true
}

// ---------- messages ----------

interface Message {
    text: string
    bad?: boolean
    undo?: () => void
    /** What the page looked like; taking it back later could lose work. */
    content: string
}
const [message, setMessage] = createSignal<Message | null>(null)
export { message }
export const content = () =>
    JSON.stringify(
        [state.cards, state.starCount, state.resources, library()],
        (key, value) => (key === "savedAs" ? undefined : value),
    )
export const closeMessage = () => setMessage(null)
function tell(text: string, more: { bad?: boolean; undo?: () => void } = {}) {
    setMessage({ text, ...more, content: content() })
}

/** Replaces the cards, with a way back. */
function replaceCards(text: string, fn: () => void) {
    const before = structuredClone(unwrap(state)) as FinderState
    fn()
    tell(text, before.cards.length ? { undo: () => setState(before) } : {})
}

// ---------- actions ----------

export const [page, setPage] = createSignal<"cards" | "saved">("cards")

export function saveSystem(c: Card, name: string) {
    const entry = { name, card: pack(c) }
    if (saveEntry("systems", entry))
        setState("cards", (o) => o.id === c.id, "savedAs", name)
}
export function saveGalaxy(name: string) {
    if (saveEntry("galaxies", packAll(name, state))) setState("savedAs", name)
}
function saveEntry<S extends Section>(section: S, entry: Library[S][number]) {
    const old = isTaken(section, entry.name)
    return change(
        (lib) => {
            const list = lib[section] as { name: string }[]
            const i = list.findIndex((e) => sameName(e.name, entry.name))
            if (i < 0) list.push(entry)
            else list[i] = entry
        },
        old ? `Replaced “${entry.name}”.` : `Saved as “${entry.name}”.`,
    )
}
export function removeEntry(section: Section, name: string) {
    change((lib) => {
        const list = lib[section] as { name: string }[]
        const i = list.findIndex((e) => sameName(e.name, name))
        if (i >= 0) list.splice(i, 1)
    }, `Deleted “${name}”.`)
}
export function renameEntry(section: Section, name: string, next: string) {
    const done = change((lib) => {
        const entry = lib[section].find((e) => sameName(e.name, name))
        if (entry) entry.name = next
    }, `Renamed to “${next}”.`)
    if (!done) return
    if (section === "systems")
        setState("cards", (c) => sameName(c.savedAs, name), "savedAs", next)
    else if (sameName(state.savedAs, name)) setState("savedAs", next)
}

/** Why a saved system cannot be added to the cards, or null. */
export const whyNotAdd = (s: SavedSystem) =>
    s.card.start ? whyNoStart() : whyNoCard(needOf(asCard(s.card)))
export const addSystem = (s: SavedSystem) =>
    putCard({ ...readCard(s.card)!, savedAs: s.name })

export function openGalaxy(g: SavedGalaxy) {
    const setup = readSetup(g)
    const instead = state.cards.length
        ? " instead of the cards that were here"
        : ""
    replaceCards(`Opened “${g.name}”${instead}.`, () =>
        setState({
            ...setup,
            card: setup.cards[0]!.id,
            variant: 0,
            slot: null,
            savedAs: g.name,
        }),
    )
    setPage("cards")
}
export function removeAllCards() {
    replaceCards(
        `Removed ${state.cards.length > 1 ? `all ${state.cards.length} cards` : "the card"}.`,
        clearCards,
    )
}

// ---------- files ----------

function download(name: string, lib: Library) {
    const url = URL.createObjectURL(
        new Blob([toText(lib, 2)], { type: "application/json" }),
    )
    const link = document.createElement("a")
    link.href = url
    // Characters that a file name cannot have.
    // eslint-disable-next-line no-control-regex
    link.download = `${name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
export const exportAll = () => download("DSP Seed Finder - saved", library())
export const exportSystem = (s: SavedSystem) =>
    download(`DSP system - ${s.name}`, { galaxies: [], systems: [s] })
export const exportGalaxy = (g: SavedGalaxy) =>
    download(`DSP galaxy - ${g.name}`, { galaxies: [g], systems: [] })

const LARGEST_FILE = 5_000_000
export async function importFiles(files: File[]) {
    const good: unknown[] = []
    const bad: string[] = []
    for (const file of files) {
        let from: ReturnType<typeof raw> = {}
        try {
            if (file.size <= LARGEST_FILE)
                from = raw(JSON.parse(await file.text()))
        } catch {
            // Not JSON: said below.
        }
        if (from.app !== APP)
            bad.push(`“${file.name}” is not a file from this page.`)
        else if (typeof from.version !== "number" || from.version > VERSION)
            bad.push(`“${file.name}” comes from a newer version of this page.`)
        else good.push(from)
    }
    const before = readLibrary()
    const lib = readLibrary()
    const sum = { galaxies: 0, systems: 0, known: 0, unreadable: 0 }
    for (const from of good) {
        const n = putAll(lib, from)
        for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += n[k]
    }
    const added = [
        sum.galaxies &&
            (sum.galaxies > 1 ? `${sum.galaxies} galaxies` : "1 galaxy"),
        sum.systems && plural(sum.systems, "system"),
    ].filter(Boolean) as string[]
    if (added.length && !write(lib)) return
    const text = [
        added.length && `Added ${listAnd(added)}.`,
        sum.known &&
            (sum.known > 1
                ? `${sum.known} were already saved.`
                : "1 was already saved."),
        sum.unreadable && `${sum.unreadable} could not be read.`,
        good.length &&
            !added.length &&
            !sum.known &&
            !sum.unreadable &&
            "There is nothing saved in that file.",
        ...bad,
    ].filter(Boolean)
    tell(text.join(" "), {
        bad: !added.length && !sum.known,
        undo: added.length ? () => write(before) : undefined,
    })
}
