// Questions for a background worker that generates galaxies.
import GalaxyWorker from "./galaxy.worker?worker"
import type { Query } from "./core"

type Question =
    | { type: "galaxy"; seed: number; starCount: number; resources: number }
    /** Which stars are what the cards ask for. */
    | { type: "match"; seed: number; query: Query }
    /** The same, but with the stars themselves. */
    | { type: "systems"; seed: number; query: Query }

/** Questions are answered one after another; null = it did not work. */
export function makeAsker() {
    let worker: Worker | null = null
    let nextId = 0
    const waiting = new Map<number, (value: unknown) => void>()
    /** After a failure the worker may be broken for good. */
    function giveUp() {
        worker?.terminate()
        worker = null
        const all = [...waiting.values()]
        waiting.clear()
        for (const answer of all) answer(null)
    }
    function start() {
        const w = new GalaxyWorker()
        w.onmessage = (e: MessageEvent<{ id: number; value: unknown }>) => {
            const { id, value } = e.data
            const answer = waiting.get(id)
            waiting.delete(id)
            answer?.(value)
            if (value === null) giveUp()
        }
        w.onerror = giveUp
        return w
    }
    return <T>(question: Question) =>
        new Promise<T | null>((resolve) => {
            const id = nextId++
            waiting.set(id, resolve as (value: unknown) => void)
            worker ??= start()
            worker.postMessage({ id, ...question })
        })
}
