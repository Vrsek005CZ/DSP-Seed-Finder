// What the sentences are about. The page hands over these facts and every
// language puts them into words in its own way.
import type { KindId, ResourceKey, StarKind } from "../game"
import type { MoreConditions } from "../model"

/** Kinds of stars; "main" and "giant" stand for all stars of that group. */
export type StarGroup = StarKind | "main" | "giant"
/** Where something holds: in the starting system, around some stars only, or
 *  in all systems. */
export type Where = "start" | "all" | StarGroup[]

/** A resource and the least amount of it, 0 = any amount will do. */
export type Wish = [key: ResourceKey, least: number]

/** What a planet must be. */
export interface PlanetFacts {
    /** Any of these types; empty = any type. */
    kinds: KindId[]
    giant: boolean
    /** A giant of any type. */
    anyGiant: boolean
    tidal: boolean
    wanted: Wish[]
    /** Amounts of ores are numbers of veins, because resources are infinite. */
    veins: boolean
    /** Moons that must be something, */
    moons: PlanetFacts[]
    /** and the number of those that can be anything. */
    plainMoons: number
}

/** What a system must be, in short. */
export interface SystemFacts {
    start: boolean
    /** How many different systems like this there must be. */
    count: number
    /** Any of these; empty = any star. */
    stars: StarKind[]
}
/** How far a system is from those of another card. */
export interface LinkFacts {
    /** Name of the other card; null = systems of one card from each other. */
    to: string | null
    /** The other card asks for several systems. */
    many: boolean
    minDist: number
    /** null = no limit; then `minDist` is not 0. */
    maxDist: number | null
}
export interface CardFacts extends SystemFacts {
    minDist: number
    maxDist: number | null
    links: LinkFacts[]
    /** At least this many, or exactly; 0 = not said. */
    planets: number
    exactPlanets: boolean
    /** Resources anywhere in the system. */
    wanted: Wish[]
    veins: boolean
    described: PlanetFacts[]
    more: MoreConditions
}

/** The planet that something is wrong with: its types or, when it has none,
 *  what must be on it. */
export interface PlanetRef {
    kinds: KindId[]
    wanted: ResourceKey[]
}
/** Planet types that can have a resource: these, or all rocky ones but these. */
export interface Carriers {
    allBut: boolean
    kinds: KindId[]
}

/** How large amounts are shortened: from this number on, with this sign and at
 *  most this many decimal places. The largest comes first. */
export type AmountStep = [from: number, sign: string, places: number]
export interface Amounts {
    steps: AmountStep[]
    perSecond: string
}

/** What came out of imported files. */
export interface ImportFacts {
    galaxies: number
    systems: number
    searches: number
    /** Already saved here. */
    known: number
    unreadable: number
}
