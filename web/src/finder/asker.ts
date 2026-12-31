// Questions for a background worker.
import GalaxyWorker from "./galaxy.worker?worker"
import type { Query } from "./core"

/** Questions are answered one after another; null = it did not work. */
export function makeAskerOf<Question extends object>(create: () => Worker) {
    let worker: Worker | null = null
    let nextId = 0
    const waiting = new Map<number, (value: unknown) => void>()
    /** After a failure the worker may be broken for good. */
    function end() {
        worker?.terminate()
        worker = null
        const all = [...waiting.values()]
        waiting.clear()
        for (const answer of all) answer(null)
    }
    function start() {
        const w = create()
        w.onmessage = (e: MessageEvent<{ id: number; value: unknown }>) => {
            const { id, value } = e.data
            const answer = waiting.get(id)
            waiting.delete(id)
            answer?.(value)
            if (value === null) end()
        }
        w.onerror = end
        return w
    }
    /** `given` = what the worker gets for itself instead of a copy. */
    const ask = <T>(question: Question, given: Transferable[] = []) =>
        new Promise<T | null>((resolve) => {
            const id = nextId++
            waiting.set(id, resolve as (value: unknown) => void)
            worker ??= start()
            worker.postMessage({ id, ...question }, given)
        })
    return Object.assign(ask, { end })
}

type GalaxyQuestion =
    | { type: "galaxy"; seed: number; starCount: number; resources: number }
    /** Which stars are what the cards ask for. */
    | { type: "match"; seed: number; query: Query }
    /** The same, but with the stars themselves. */
    | { type: "systems"; seed: number; query: Query }

/** Asks a worker that generates galaxies. */
export const makeAsker = () =>
    makeAskerOf<GalaxyQuestion>(() => new GalaxyWorker())
