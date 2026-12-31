// Generates galaxies with the core of DSP Seed Finder, away from the page.
import init, { SystemFinder, generate, generateStars } from "worldgen-wasm"
import { CardMatch, Query, gameDesc } from "./core"

const ready = init()
let finder: SystemFinder | null = null
let query = ""

function match(seed: number, wanted: Query): CardMatch[] {
    const key = JSON.stringify(wanted)
    if (key !== query || !finder) {
        finder?.free()
        finder = new SystemFinder(wanted.game, wanted.cards)
        query = key
    }
    return finder.matches(seed)
}

self.onmessage = async (e: MessageEvent) => {
    const { id, type, seed } = e.data
    const answer = (value: unknown) => self.postMessage({ id, value })
    try {
        await ready
        if (type === "galaxy") {
            const { starCount, resources } = e.data
            // Real veins instead of estimates.
            answer(generate(seed, gameDesc(starCount, resources)))
        } else if (type === "match") answer(match(seed, e.data.query))
        else {
            // Veins of the whole galaxy would take much longer.
            const wanted: Query = e.data.query
            const cards = match(seed, wanted).map((m) => m.taken)
            const some = Uint32Array.from(cards.flat())
            const stars: Star[] = generateStars(seed, wanted.game, some)
            answer(
                cards.map((taken) =>
                    taken.map((i) => stars.find((s) => s.index === i)),
                ),
            )
        }
    } catch {
        answer(null)
    }
}
