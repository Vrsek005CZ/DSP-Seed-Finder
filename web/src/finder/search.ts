// Looks through all seeds for galaxies that have what the cards ask for.
import {
    batch,
    createEffect,
    createMemo,
    createRoot,
    createSignal,
    on,
    onCleanup,
    untrack,
} from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { makeAsker } from "./asker"
import {
    BLOCK,
    BLOCKS,
    Folder,
    GameDesc,
    Query,
    SearchAnswer,
    SearchOrder,
    isPreparedFor,
} from "./core"
import { MAX_SEED, starKind } from "./galaxy"
import type { StarKind } from "./game"
import { problems } from "./limits"
import { Card, raw, rawList, sceneOf, state } from "./model"
import { SearchThread, startThread } from "./native"
import {
    building,
    buildingRate,
    buildingTime,
    folder,
    lose,
    place,
    ready,
    unlock,
    want,
} from "./prepared"
import { queryOf } from "./query"

export const ALL_SEEDS = MAX_SEED + 1
/** It stops after so many finds: more of them would only be a sign that the
 *  cards ask for too little. */
export const ENOUGH = 500
/** How long one thread works on an order, milliseconds. */
const ORDER_TIME = 120
const STORAGE_KEY = "dsp-seed-finder-search"
const THREADS_KEY = "dsp-seed-finder-threads"

const read = (key: string): unknown => {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "null")
    } catch {
        return null
    }
}
function write(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value))
    } catch {
        // It works, only nothing is remembered.
    }
}

// ---------- what to look for ----------

export const isImpossible = (c: Card) => {
    const scene = sceneOf(c, true)
    return c.variants.every((v) => problems(scene, v).length > 0)
}
const { query, key, blocked } = createRoot(() => {
    const query = createMemo(() => queryOf(state))
    return {
        query,
        /** Same key = same finds. */
        key: createMemo(() => JSON.stringify(query())),
        /** Why there is nothing to look for. */
        blocked: createMemo(() =>
            !state.cards.length
                ? ("empty" as const)
                : state.cards.some(isImpossible)
                  ? ("impossible" as const)
                  : null,
        ),
    }
})
export { query, key, blocked }

// ---------- threads ----------

export const MOST_THREADS = Math.max(1, navigator.hardwareConcurrency || 4)
interface Power {
    threads: number
    /** So many times faster than a single thread; null = not measured yet. */
    gain: number | null
}
function readPower(): Power {
    const from = raw(read(THREADS_KEY))
    const fits = (n: unknown): n is number =>
        typeof n === "number" && n >= 1 && n <= MOST_THREADS
    // One thread is left for the page and the rest of the computer.
    const usual = Math.max(1, MOST_THREADS - 1)
    const threads = fits(from.threads) ? Math.round(from.threads) : usual
    return { threads, gain: fits(from.gain) ? from.gain : null }
}
const [power, setPowerOnly] = createSignal(readPower())
const setPower = (p: Power) => {
    setPowerOnly(p)
    write(THREADS_KEY, p)
}
export const threads = () => power().threads
export function setThreads(n: number) {
    const goesOn = searching()
    pause()
    setPower({ threads: n, gain: null })
    if (goesOn) search()
}
/** Two threads share one core, so more of them bring less and less. */
const gain = () => power().gain ?? 1 + (power().threads - 1) * 0.4

// ---------- the search ----------

export interface Run {
    query: Query
    key: string
    /** All seeds before this one have been checked. */
    next: number
}
/** A system that was found for a card. */
export interface FoundStar {
    index: number
    name: string
    kind: StarKind
    distance: number
    position: Position
}

function readRun(): { run: Run | null; found: number[]; limit: number } {
    const from = raw(read(STORAGE_KEY))
    const q = raw(from.query)
    const next = from.next
    const found = rawList(from.found, 100 * ENOUGH).filter(
        (n): n is number => Number.isInteger(n) && (n as number) <= MAX_SEED,
    )
    if (
        from.version !== 1 ||
        !Array.isArray(q.cards) ||
        !q.game ||
        !Number.isInteger(next) ||
        (next as number) > ALL_SEEDS
    )
        return { run: null, found: [], limit: ENOUGH }
    const saved = q as unknown as Query
    return {
        run: { query: saved, key: JSON.stringify(saved), next: next as number },
        found,
        limit: Math.max(ENOUGH, Math.ceil(found.length / ENOUGH) * ENOUGH),
    }
}
const old = readRun()
const [run, setRun] = createSignal<Run | null>(old.run)
/** Seeds that have everything, the lowest first. */
const [found, setFound] = createSignal<number[]>(old.found)
const [searching, setSearching] = createSignal(false)
const [broken, setBroken] = createSignal(false)
/** All threads wait for a file that is being prepared. */
const [waiting, setWaiting] = createSignal(false)
interface Pace {
    /** Seeds per second. */
    rate: number
    /** With prepared answers? */
    prepared: boolean
}
/** null = not known. */
const [pace, setPace] = createSignal<Pace | null>(null)
export { run, found, searching, broken, waiting }
export const speed = () => (waiting() ? 0 : (pace()?.rate ?? 0))
let limit = old.limit

/** Can the search use the file with this seed? */
const isPrepared = (game: GameDesc, seed: number) =>
    isPreparedFor(game) && !!ready()[Math.floor(seed / BLOCK)]

/** The finds belong to the cards as they are now. */
export const upToDate = () => run()?.key === key()
export const finished = () => (run()?.next ?? 0) >= ALL_SEEDS
export const isFull = () => found().length >= limit

const save = () => {
    const r = run()
    if (r)
        write(STORAGE_KEY, {
            version: 1,
            query: r.query,
            next: r.next,
            found: found(),
        })
}

let stop = () => {}
/** It can go on later from the same place. */
export const pause = () => stop()

/** The browser has already asked about the folder with prepared answers. */
let hasAsked = false

/** Starts, or goes on when the cards are still the same. */
export function search(fromStart = false) {
    if (searching() || blocked()) return
    if (place() === "locked" && !hasAsked && isPreparedFor(query().game)) {
        hasAsked = true
        void unlock().then(() => search(fromStart))
        return
    }
    if (fromStart || !upToDate()) {
        limit = ENOUGH
        batch(() => {
            setRun({ query: query(), key: key(), next: 0 })
            setFound([])
            setSystems(reconcile({}))
        })
    }
    if (finished()) return
    if (isFull()) limit = found().length + ENOUGH
    work(run()!)
}

function work(r: Run) {
    const crew: SearchThread[] = []
    const answers = new Map<number, SearchAnswer>()
    /** All seeds before this one have been checked. */
    let next = r.next
    /** What nobody has got yet. */
    const left = [{ first: next, end: ALL_SEEDS }]
    /** Threads that wait for a file. */
    const idle = new Set<() => void>()
    let finds: number[] = []
    let shown = 0
    let saved = performance.now()
    /** Where it was at what time, for the last few seconds; only while it goes
     *  in the same way. */
    let marks: [time: number, seed: number][] = []
    let prepared = false
    let dispose = () => {}
    batch(() => {
        setSearching(true)
        setBroken(false)
        setPace(null)
    })

    function show(now = performance.now()) {
        shown = now
        marks = marks.filter(([time]) => now - time < 6000)
        const from = marks[0]
        batch(() => {
            if (from && now - from[0] > 400) {
                const rate = ((next - from[1]) / (now - from[0])) * 1000
                setPace({ rate, prepared })
            }
            setRun({ ...r, next })
            if (finds.length) setFound((all) => [...all, ...finds])
            finds = []
        })
        if (now - saved > 5000) {
            saved = now
            save()
        }
    }
    function end(failed = false) {
        for (const w of crew) w.terminate()
        stop = () => {}
        dispose()
        const usual = marks.length > 8 && !prepared
        show()
        // Remembered for the next estimate; the first moments do not count.
        const alone = sample()?.key === r.key ? sample()!.rates.usual : 0
        if (usual && alone && pace() && !building())
            setPower({
                threads: crew.length,
                gain: Math.min(crew.length, Math.max(1, pace()!.rate / alone)),
            })
        batch(() => {
            setSearching(false)
            setWaiting(false)
            setBroken(failed)
        })
        want(0)
        save()
    }
    function take(a: SearchAnswer) {
        answers.set(a.first, a)
        // Answers do not come in the order in which the seeds were given out.
        for (let b = answers.get(next); b; b = answers.get(next)) {
            answers.delete(next)
            const room = limit - found().length - finds.length
            if (b.seeds.length >= room) {
                finds.push(...b.seeds.slice(0, room))
                next = b.seeds[room - 1]! + 1
                return end()
            }
            finds.push(...b.seeds)
            next += b.count
        }
        const now = performance.now()
        if (isPrepared(r.query.game, next) !== prepared) {
            prepared = !prepared
            marks = []
        }
        if (now - (marks.at(-1)?.[0] ?? 0) > 100) marks.push([now, next])
        if (next >= ALL_SEEDS) return end()
        // The first find is shown at once.
        if (now - shown > (found().length ? 250 : finds.length ? 0 : 250))
            show(now)
    }

    /** An order for a thread; null = there is nothing to do now. */
    function pick(size: { usual: number; prepared: number }) {
        const range = left[0]
        if (!range) return null
        const { first } = range
        const block = Math.floor(first / BLOCK)
        const prepared = isPrepared(r.query.game, first)
        if (!prepared && isWorthWaiting()) {
            want(block)
            return null
        }
        const count = Math.min(
            prepared ? size.prepared : size.usual,
            range.end - first,
            (block + 1) * BLOCK - first,
        )
        range.first += count
        if (range.first === range.end) left.shift()
        return { first, count, prepared }
    }
    /** Do all threads wait? Then no answer will come that would show the last
     *  finds. */
    function rest() {
        const all = idle.size === crew.length
        if (all && !waiting()) show()
        setWaiting(all)
    }
    function start() {
        const w = startThread()
        const size = { usual: 50, prepared: 2000 }
        let last: ReturnType<typeof pick> = null
        const give = () => {
            last = pick(size)
            if (last) order(w, last)
            else idle.add(give)
        }
        w.onmessage = (e) => {
            const a = e.data
            if (!a) return end(true)
            if (a.lost) {
                // Once more without the file.
                lose(Math.floor(a.first / BLOCK))
                left.push({ first: a.first, end: a.first + a.count })
                left.sort((a, b) => a.first - b.first)
            } else {
                const kind = last?.prepared ? "prepared" : "usual"
                const better = (a.count * ORDER_TIME) / Math.max(1, a.took)
                size[kind] = Math.ceil(
                    Math.min(
                        kind === "usual" ? 20_000 : BLOCK,
                        4 * size[kind],
                        Math.max(size[kind] / 4, 5, better),
                    ),
                )
                take(a)
            }
            if (!searching()) return
            give()
            rest()
        }
        w.onerror = () => end(true)
        crew.push(w)
        order(w, r.query)
        const files = folder()
        if (files) order(w, { folder: files })
        give()
    }

    stop = () => end()
    createRoot((end) => {
        dispose = end
        const wake = () => {
            const all = [...idle]
            idle.clear()
            for (const give of all) give()
            rest()
        }
        createEffect(on([ready, building], wake, { defer: true }))
        // The folder may be chosen only now.
        const tell = (files: Folder | null) => {
            if (files) for (const w of crew) order(w, { folder: files })
        }
        createEffect(on(folder, tell, { defer: true }))
    })
    for (let i = 0; i < threads(); i++) start()
    rest()
}
const order = (w: SearchThread, what: SearchOrder) => w.postMessage(what)

// ---------- systems of the found galaxies ----------

/** For each found seed and each card the systems that it was found for. */
const [systems, setSystems] = createStore<
    Record<number, FoundStar[][] | undefined>
>({})
export { systems }
const ask = makeAsker()
const asked = new Set<string>()

export async function loadSystems(seed: number) {
    const r = run()
    if (!r || systems[seed]) return
    const id = `${seed} ${r.key}`
    if (asked.has(id)) return
    asked.add(id)
    const stars = await ask<Star[][]>({ type: "systems", seed, query: r.query })
    asked.delete(id)
    if (!stars || run()?.key !== r.key) return
    setSystems(
        seed,
        stars.map((some) =>
            some.map((s) => ({
                index: s.index,
                name: s.name,
                kind: starKind(s),
                distance: Math.hypot(...s.position),
                position: s.position,
            })),
        ),
    )
}

// ---------- how rare it is ----------

interface Sample {
    key: string
    /** See `sampled`. */
    about: string
    seeds: number
    hits: number
    /** Seeds per second on one thread; 0 = not known. */
    rates: Rates
}
interface Rates {
    usual: number
    prepared: number
}
const [sample, setSample] = createSignal<Sample | null>(null)
/** Milliseconds: wait for the next change, then try random seeds for so long;
 *  it is over sooner when there are enough finds. */
const WAIT = 500
const LEAST = 700
const MOST = 2500
const ENOUGH_HITS = 12
/** Enough to find out only how fast it goes. */
const SHORT = 250

const files = createRoot(() =>
    createMemo(() => {
        const count = isPreparedFor(query().game)
            ? ready().filter(Boolean).length
            : 0
        return !count ? "none" : count < BLOCKS ? "some" : "all"
    }),
)

/** What a sample has to be about. */
const sampled = createRoot(() => createMemo(() => `${key()} ${files()}`))

function trySome(wanted: Query, key: string) {
    const w = startThread()
    const about = sampled()
    const seen = { seeds: 0, hits: 0 }
    const last = untrack(sample)
    const usual = last?.key === key ? last.rates.usual : 0
    const rates: Rates = { usual, prepared: 0 }
    /** Ready files. They say more about how rare it is, but if some are missing,
     *  the usual speed is needed too. */
    const some =
        files() === "none" ? [] : ready().flatMap((r, i) => (r ? i : []))
    let kind: keyof Rates =
        some.length && (usual || files() === "all") ? "prepared" : "usual"
    let [size, seeds, took] = [0, 0, 0]
    /** What is left of the last file; no seed is tried twice. */
    let left = { first: 0, end: 0 }

    const random = (n: number) => Math.floor(Math.random() * n)
    function begin() {
        ;[size, seeds, took] = [kind === "usual" ? 40 : 2000, 0, 0]
    }
    /** Seeds from many places, so that the guess is good; null = that is all. */
    function pick() {
        if (kind === "usual")
            return { first: random(ALL_SEEDS - size), count: size }
        if (left.first === left.end) {
            const [block] = some.splice(random(some.length), 1)
            if (block === undefined) return null
            left = { first: block * BLOCK, end: (block + 1) * BLOCK }
        }
        const { first, end } = left
        const count = Math.min(size, end - first)
        left.first += count
        return { first, count }
    }
    function give() {
        const seeds = pick()
        if (seeds) order(w, { ...seeds, prepared: kind === "prepared" })
        else end()
    }
    function tell() {
        const rate = (seeds / Math.max(1, took)) * 1000
        rates[kind] = rate * company()
        setSample({ key, about, ...seen, rates: { ...rates } })
    }
    function end() {
        if (seeds) tell()
        w.terminate()
    }
    w.onmessage = (e) => {
        const a = e.data
        if (!a) return w.terminate()
        if (a.lost) {
            lose(Math.floor(a.first / BLOCK))
            left = { first: 0, end: 0 }
            return give()
        }
        seeds += a.count
        took += a.took
        seen.seeds += a.count
        seen.hits += a.seeds.length
        const better = (a.count * 60) / Math.max(1, a.took)
        size = Math.ceil(Math.min(BLOCK, 4 * size, Math.max(5, better)))
        if (took > 150) tell()
        if (kind === "usual" && some.length) {
            if (took > SHORT) {
                kind = "prepared"
                begin()
            }
        } else if (took > MOST || (took > LEAST && seen.hits >= ENOUGH_HITS))
            return end()
        give()
    }
    w.onerror = () => w.terminate()
    order(w, wanted)
    const from = folder()
    if (from) order(w, { folder: from })
    begin()
    give()
    return () => w.terminate()
}

export interface Odds {
    /** One seed in so many has everything; null = none found so far. */
    one: number | null
    /** So many seeds have been tried. */
    tried: number
    /** Seconds for all seeds that are left; null = not known yet. */
    seconds: number | null
}
/** null = not known yet. */
export function odds(): Odds | null {
    const s = sample()?.key === key() ? sample() : null
    const r = upToDate() ? run() : null
    // What the search has already seen says more than a few random seeds.
    const tried = (s?.seeds ?? 0) + (r?.next ?? 0)
    const hits = (s?.hits ?? 0) + (r ? found().length : 0)
    if (!tried) return null
    const seconds = timeFrom(r?.next ?? 0)
    const one = hits ? tried / hits : null
    return { one, tried: Math.min(tried, ALL_SEEDS), seconds }
}
/** The search and the preparing of files share the processor. */
const company = () => (building() ? 2 : 1)
/** Seeds per second as it goes now, or as it would go; 0 = not known. */
function rateOf(kind: keyof Rates) {
    const now = searching() ? pace() : null
    if (now?.prepared === (kind === "prepared")) return now.rate
    const s = sample()
    return s?.key === key() ? (s.rates[kind] * gain()) / company() : 0
}
/** To prepare a file takes about as long as a slow search does without it, so it
 *  waits for the file. A quick search goes on along with the preparing. */
function isWorthWaiting() {
    if (!building() || !isPreparedFor(query().game)) return false
    const usual = rateOf("usual")
    // Files would be ready sooner if the search did not run now.
    const isRunning = searching() && pace()?.prepared === false
    return !!usual && usual < buildingRate() * (isRunning ? 2 : 1)
}

/** Seconds for all seeds from this one on. */
function timeFrom(next: number): number | null {
    const game = query().game
    const left = { usual: 0, prepared: 0 }
    for (let first = next; first < ALL_SEEDS; ) {
        const end = (Math.floor(first / BLOCK) + 1) * BLOCK
        left[isPrepared(game, first) ? "prepared" : "usual"] += end - first
        first = end
    }
    const time = (kind: keyof Rates) =>
        !left[kind] ? 0 : rateOf(kind) ? left[kind] / rateOf(kind) : null
    const wait = left.usual > 0 && isWorthWaiting()
    const usual = wait ? buildingTime() : time("usual")
    const prepared = time("prepared")
    return usual === null || prepared === null ? null : usual + prepared
}

createRoot(() => {
    // Finds for other cards would only confuse.
    createEffect(on(key, () => !upToDate() && pause(), { defer: true }))
    createEffect(() => {
        const wanted = query()
        const k = key()
        const about = sampled()
        if (blocked() || searching()) return
        if (untrack(sample)?.about === about) return
        let end = () => {}
        const timer = setTimeout(() => (end = trySome(wanted, k)), WAIT)
        onCleanup(() => {
            clearTimeout(timer)
            end()
        })
    })
})
addEventListener("pagehide", () => searching() && save())
