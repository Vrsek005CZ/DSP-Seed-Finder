// What the page hands over to the core, see src/systems.rs. The workers use this
// file too, so nothing of the page may be imported here.

export interface Need {
    resource: { type: "Vein"; value: string } | { type: string; value: number }
    least: number
}
export interface PlanetSpec {
    themes: number[]
    resources: Need[]
    tidal: boolean
    around: number | null
}
export interface SystemSpec {
    stars: string[]
    minDistance: number
    maxDistance: number | null
    resources: Need[]
    planetCount: number
    exactCount: boolean
    planets: PlanetSpec[]
    luminosity: number
    dysonRadius: number
    inDyson: number
    tidal: number
    maxHives: number | null
}
export interface SystemCard {
    start: boolean
    count: number
    variants: SystemSpec[]
}
export interface GameDesc {
    starCount: number
    resourceMultiplier: number
    hiveInitialColonize: number
    hiveMaxDensity: number
    useActualVeins: boolean
}
export interface Query {
    game: GameDesc
    cards: SystemCard[]
}

export const gameDesc = (starCount: number, resources: number): GameDesc => ({
    starCount,
    resourceMultiplier: resources,
    // As a new game offers it.
    hiveInitialColonize: 1,
    hiveMaxDensity: 1,
    useActualVeins: true,
})

/** Stars of a galaxy that are what a card asks for. */
export interface CardMatch {
    /** Indexes of all of them. */
    all: number[]
    /** Those that are left for this card when every card has its own; empty if
     *  there are not enough for all cards. */
    taken: number[]
}

/** What a searching thread gets: what to look for comes first, then blocks of
 *  seeds one after another. */
export type SearchOrder = Query | { first: number; count: number }
export interface SearchAnswer {
    first: number
    count: number
    /** Seeds that have everything. */
    seeds: number[]
    /** Time it took, in milliseconds. */
    took: number
}
