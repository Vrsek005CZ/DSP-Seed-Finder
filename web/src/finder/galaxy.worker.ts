// Generates one galaxy with the core of DSP Seed Finder, away from the page.
import init, { generate } from "worldgen-wasm"

const ready = init()

self.onmessage = async (e: MessageEvent) => {
    const { seed, starCount, resources } = e.data
    try {
        await ready
        const galaxy = generate(seed, {
            starCount,
            resourceMultiplier: resources,
            hiveInitialColonize: 1,
            hiveMaxDensity: 1,
            // Real veins instead of estimates.
            useActualVeins: true,
        })
        self.postMessage(galaxy)
    } catch {
        self.postMessage(null)
    }
}
