// The cards in the form that the core understands.
import { Need, PlanetSpec, Query, SystemSpec, gameDesc } from "./core"
import { ResourceKey, kindOf } from "./game"
import { Setup, Slot, Spec, Wanted, isGiant } from "./model"

/** Item ids in the game. */
const GASES: Partial<Record<ResourceKey, number>> = {
    GasFireice: 1011,
    GasHydrogen: 1120,
    GasDeuterium: 1121,
}
const OCEANS: Partial<Record<ResourceKey, number>> = {
    Water: 1000,
    Sulfur: 1116,
}

const needs = (wanted: Wanted): Need[] =>
    (Object.entries(wanted) as [ResourceKey, number][])
        // The order of clicks makes no difference.
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, least]) => ({
            resource: GASES[key]
                ? { type: "Gas", value: GASES[key] }
                : OCEANS[key]
                  ? { type: "Ocean", value: OCEANS[key] }
                  : { type: "Vein", value: key },
            least,
        }))

function planets(slots: Slot[]): PlanetSpec[] {
    // Giants come first, so that moons can point at them.
    const order = [
        ...slots.filter(isGiant),
        ...slots.filter((s) => !isGiant(s)),
    ]
    return order.map((s) => {
        const giant = order.findIndex((g) => g.id === s.around)
        return {
            themes: s.kinds.flatMap((k) => kindOf(k).themes),
            resources: needs(s.wanted),
            tidal: s.tidal,
            around: giant < 0 ? null : giant,
        }
    })
}
const system = (v: Spec): SystemSpec => ({
    stars: [...v.stars],
    minDistance: v.minDist,
    maxDistance: v.maxDist,
    resources: needs(v.wanted),
    planetCount: v.planets,
    exactCount: v.exactPlanets,
    planets: planets(v.slots),
    luminosity: v.more.luminosity,
    dysonRadius: v.more.dyson,
    inDyson: v.more.inDyson,
    tidal: v.more.tidal,
    maxHives: v.more.hives,
})

export const queryOf = (s: Setup): Query => ({
    game: gameDesc(s.starCount, s.resources),
    cards: s.cards.map((c) => ({
        start: c.start,
        count: c.count,
        variants: c.variants.map(system),
    })),
})
