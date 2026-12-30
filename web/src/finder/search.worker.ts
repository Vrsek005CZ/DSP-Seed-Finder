// One of the threads that look through seeds with the core of DSP Seed Finder.
import init, { SystemFinder } from "worldgen-wasm"
import type { SearchAnswer, SearchOrder } from "./core"

const send = (answer: SearchAnswer | null) => self.postMessage(answer)

let finder: SystemFinder | null = null
let queue: Promise<unknown> = init()

self.onmessage = (e: MessageEvent<SearchOrder>) => {
    const order = e.data
    queue = queue
        .then(() => {
            if ("cards" in order) {
                finder = new SystemFinder(order.game, order.cards)
                return
            }
            const { first, count } = order
            const start = performance.now()
            const seeds = Array.from(finder!.search(first, count))
            send({ first, count, seeds, took: performance.now() - start })
        })
        .catch(() => send(null))
}
