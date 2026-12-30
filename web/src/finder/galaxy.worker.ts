// Generates galaxies with the core of DSP Seed Finder, away from the page.
import init, { SystemFinder, generate } from "worldgen-wasm"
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
            // The names and distances only; veins would take much longer.
            const wanted: Query = e.data.query
            const { stars } = generate(seed, {
                ...wanted.game,
                useActualVeins: false,
            })
            answer(
                match(seed, wanted).map((m) =>
                    m.taken.map((i) => ({ ...stars[i], planets: [] })),
                ),
            )
        }
    } catch {
        answer(null)
    }
}
