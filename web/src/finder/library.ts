// Saved systems and galaxies: kept in this browser, exported to files and read
// back from them.
import { createSignal } from "solid-js"
import { unwrap } from "solid-js/store"
import {
    Card,
    FinderState,
    Link,
    NAME_LENGTH,
    Setup,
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
    systemFacts,
    whyNoCard,
    whyNoStart,
} from "./model"
import { t } from "./lang"
import { needOf } from "./limits"

/** A card without what matters only on the page. */
export type PackedCard = Pick<Card, "start" | "count" | "variants"> & {
    /** Here `to` is the position of the other card. Missing = none. */
    links?: Link[]
}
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

/** The same card always packs to the same thing, whatever its ids were. `cards`
 *  are those that stay with it; links with others are left out. */
function pack(c: Card, cards: Card[]): PackedCard {
    const { start, count, variants } = readCard(unwrap(c))!
    for (const v of variants) {
        let n = 0
        renew(v, () => ++n)
    }
    const links = c.links.flatMap(({ to, minDist, maxDist }) => {
        const i = cards.findIndex((o) => o.id === to)
        return i < 0 ? [] : { to: i, minDist, maxDist }
    })
    return { start, count, variants, ...(links.length ? { links } : {}) }
}
const packAll = (name: string, s: Setup): SavedGalaxy => ({
    name,
    starCount: s.starCount,
    resources: s.resources,
    cards: s.cards.map((c) => pack(c, s.cards)),
})
/** For showing it; it is not on the page yet. */
export const asCard = (c: PackedCard): Card => ({
    links: [],
    ...c,
    id: 0,
    savedAs: "",
})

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
        t().saved.systemName(systemFacts(c), distText(c.variants[0]!)),
        library().systems,
    )
export const nameForGalaxy = () =>
    state.savedAs || freeName(t().saved.galaxyName, library().galaxies)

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
        return card && { name, card: pack(card, [card]) }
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
        tell(t().done.notSaved, { bad: true })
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

export const [page, setPage] = createSignal<
    "cards" | "results" | "galaxy" | "saved"
>("cards")

export function saveSystem(c: Card, name: string) {
    const entry = { name, card: pack(c, [c]) }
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
        old ? t().done.replaced(entry.name) : t().done.saved(entry.name),
    )
}
export function removeEntry(section: Section, name: string) {
    change((lib) => {
        const list = lib[section] as { name: string }[]
        const i = list.findIndex((e) => sameName(e.name, name))
        if (i >= 0) list.splice(i, 1)
    }, t().done.deleted(name))
}
export function renameEntry(section: Section, name: string, next: string) {
    const done = change((lib) => {
        const entry = lib[section].find((e) => sameName(e.name, name))
        if (entry) entry.name = next
    }, t().done.renamed(next))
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
    replaceCards(t().done.opened(g.name, state.cards.length > 0), () =>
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
    replaceCards(t().done.removedCards(state.cards.length), clearCards)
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
export const exportAll = () => download(t().saved.fileAll, library())
export const exportSystem = (s: SavedSystem) =>
    download(t().saved.fileSystem(s.name), { galaxies: [], systems: [s] })
export const exportGalaxy = (g: SavedGalaxy) =>
    download(t().saved.fileGalaxy(g.name), { galaxies: [g], systems: [] })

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
        if (from.app !== APP) bad.push(t().done.foreignFile(file.name))
        else if (typeof from.version !== "number" || from.version > VERSION)
            bad.push(t().done.newerFile(file.name))
        else good.push(from)
    }
    const before = readLibrary()
    const lib = readLibrary()
    const sum = { galaxies: 0, systems: 0, known: 0, unreadable: 0 }
    for (const from of good) {
        const n = putAll(lib, from)
        for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += n[k]
    }
    const added = sum.galaxies + sum.systems > 0
    if (added && !write(lib)) return
    const said = t().done.imported(sum)
    if (good.length && !said.length) said.push(t().done.emptyFile)
    tell(t().join([...said, ...bad]), {
        bad: !added && !sum.known,
        undo: added ? () => write(before) : undefined,
    })
}
