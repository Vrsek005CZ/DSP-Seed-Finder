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
import type { Query, SearchAnswer, SearchOrder } from "./core"
import { MAX_SEED, starKind } from "./galaxy"
import type { StarKind } from "./game"
import { problems } from "./limits"
import { Card, raw, rawList, sceneOf, state } from "./model"
import { queryOf } from "./query"
import SearchWorker from "./search.worker?worker"

export const ALL_SEEDS = MAX_SEED + 1
/** It stops after so many finds: more of them would only be a sign that the
 *  cards ask for too little. */
export const ENOUGH = 500
/** How long one thread works on a block of seeds, milliseconds. */
const BLOCK_TIME = 120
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
/** Seeds per second; 0 = not known. */
const [speed, setSpeed] = createSignal(0)
export { run, found, searching, broken, speed }
let limit = old.limit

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

/** Starts, or goes on when the cards are still the same. */
export function search(fromStart = false) {
    if (searching() || blocked()) return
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
    const crew: Worker[] = []
    const answers = new Map<number, SearchAnswer>()
    let next = r.next
    /** The first seed that nobody has got yet. */
    let free = next
    let finds: number[] = []
    let shown = 0
    let saved = performance.now()
    /** Where it was at what time, for the last few seconds. */
    let marks: [time: number, seed: number][] = []
    batch(() => {
        setSearching(true)
        setBroken(false)
        setSpeed(0)
    })

    function show(now = performance.now()) {
        shown = now
        marks = marks.filter(([time]) => now - time < 6000)
        const from = marks[0]
        batch(() => {
            if (from && now - from[0] > 400)
                setSpeed(((next - from[1]) / (now - from[0])) * 1000)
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
        const first = marks[0]
        show()
        // Remembered for the next estimate; the first moments do not count.
        const one = sample()
        if (first && speed() && one?.key === r.key && marks.length > 8)
            setPower({
                threads: crew.length,
                gain: Math.min(crew.length, Math.max(1, speed() / one.rate)),
            })
        batch(() => {
            setSearching(false)
            setBroken(failed)
        })
        save()
    }
    function take(a: SearchAnswer) {
        answers.set(a.first, a)
        // Blocks do not come back in the order in which they were given out.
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
        if (now - (marks.at(-1)?.[0] ?? 0) > 100) marks.push([now, next])
        if (next >= ALL_SEEDS) return end()
        // The first find is shown at once.
        if (now - shown > (found().length ? 250 : finds.length ? 0 : 250))
            show(now)
    }

    stop = () => end()
    for (let i = 0; i < threads(); i++) {
        const w = new SearchWorker()
        let size = 50
        const give = () => {
            const count = Math.min(size, ALL_SEEDS - free)
            if (count <= 0) return
            order(w, { first: free, count })
            free += count
        }
        w.onmessage = (e: MessageEvent<SearchAnswer | null>) => {
            const a = e.data
            if (!a) return end(true)
            const better = (a.count * BLOCK_TIME) / Math.max(1, a.took)
            size = Math.ceil(
                Math.min(20_000, 4 * size, Math.max(size / 4, 5, better)),
            )
            take(a)
            if (searching()) give()
        }
        w.onerror = () => end(true)
        crew.push(w)
        order(w, r.query)
        give()
    }
}
const order = (w: Worker, what: SearchOrder) => w.postMessage(what)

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
            })),
        ),
    )
}

// ---------- how rare it is ----------

interface Sample {
    key: string
    seeds: number
    hits: number
    /** Seeds per second on one thread. */
    rate: number
}
const [sample, setSample] = createSignal<Sample | null>(null)
/** Milliseconds: wait for the next change, then try random seeds for so long;
 *  it is over sooner when there are enough finds. */
const WAIT = 500
const LEAST = 700
const MOST = 2500
const ENOUGH_HITS = 12

function trySome(wanted: Query, key: string) {
    const w = new SearchWorker()
    let [seeds, hits, took] = [0, 0, 0]
    let size = 40
    const give = () =>
        order(w, {
            // From many places, so that the guess is good.
            first: Math.floor(Math.random() * (ALL_SEEDS - size)),
            count: size,
        })
    w.onmessage = (e: MessageEvent<SearchAnswer | null>) => {
        const a = e.data
        if (!a) return w.terminate()
        seeds += a.count
        hits += a.seeds.length
        took += a.took
        size = Math.ceil(
            Math.min(
                4 * size,
                Math.max(5, (a.count * 60) / Math.max(1, a.took)),
            ),
        )
        if (took > 150)
            setSample({ key, seeds, hits, rate: (seeds / took) * 1000 })
        if (took > MOST || (took > LEAST && hits >= ENOUGH_HITS)) w.terminate()
        else give()
    }
    w.onerror = () => w.terminate()
    order(w, wanted)
    give()
    return () => w.terminate()
}

export interface Odds {
    /** One seed in so many has everything; null = none found so far. */
    one: number | null
    /** So many seeds have been tried. */
    tried: number
    /** Seconds for all seeds that are left. */
    seconds: number
}
/** null = not known yet. */
export function odds(): Odds | null {
    const s = sample()?.key === key() ? sample() : null
    const r = upToDate() ? run() : null
    // What the search has already seen says more than a few random seeds.
    const tried = (s?.seeds ?? 0) + (r?.next ?? 0)
    const hits = (s?.hits ?? 0) + (r ? found().length : 0)
    const rate = (searching() && speed()) || (s ? s.rate * gain() : 0)
    if (!tried || !rate) return null
    return {
        one: hits ? tried / hits : null,
        tried,
        seconds: (ALL_SEEDS - (r?.next ?? 0)) / rate,
    }
}

createRoot(() => {
    // Finds for other cards would only confuse.
    createEffect(on(key, () => !upToDate() && pause(), { defer: true }))
    createEffect(() => {
        const wanted = query()
        const k = key()
        if (blocked() || searching()) return
        if (untrack(sample)?.key === k) return
        let end = () => {}
        const timer = setTimeout(() => (end = trySome(wanted, k)), WAIT)
        onCleanup(() => {
            clearTimeout(timer)
            end()
        })
    })
})
addEventListener("pagehide", () => searching() && save())
