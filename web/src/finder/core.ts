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
/** How far each system of a card is from each system of another one. */
export interface Link {
    /** Position of the other card; it can be the same one. */
    to: number
    minDistance: number
    maxDistance: number | null
}
export interface SystemCard {
    start: boolean
    count: number
    variants: SystemSpec[]
    /** Missing = none. */
    links?: Link[]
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
export type SearchOrder = Query | { folder: Folder } | SeedOrder
export interface SeedOrder {
    first: number
    count: number
    /** With the help of a file with prepared answers; all seeds must be in one. */
    prepared: boolean
}
export interface SearchAnswer {
    first: number
    count: number
    /** Seeds that have everything. */
    seeds: number[]
    /** Time it took, in milliseconds. */
    took: number
    /** The file could not be read, so nothing has been searched. */
    lost: boolean
}

// ---------- prepared answers, see src/index.rs ----------

/** Seeds in one file. */
export const BLOCK = 1_000_000
/** Files for all seeds. */
export const BLOCKS = 100
export const FILE_BYTES = 107_875_256
/** Only searches in such galaxies can use them. */
export const isPreparedFor = (game: GameDesc) =>
    game.starCount === 64 && game.resourceMultiplier === 1

/** Where the files are: a handle in a browser, a path in the program for
 *  Windows. */
export type Folder = FileSystemDirectoryHandle | string
export interface FolderContent {
    /** Is the folder there at all? */
    found: boolean
    /** Numbers of finished files. */
    ready: number[]
    /** Bytes that still fit there; null = not known. */
    free: number | null
}
/** How the making of a file ended. */
export type Outcome =
    | "done"
    | "stopped"
    /** The disk is full. */
    | "full"
    /** It could not be written for some other reason. */
    | "failed"

/** Questions for files.worker.ts. */
export type FileQuestion =
    /** Answers about some seeds of one file. */
    | { type: "prepare"; first: number; count: number }
    /** Puts together a new file from them. */
    | { type: "begin"; block: number }
    | { type: "put"; first: number; piece: Uint8Array }
    | { type: "write"; block: number; folder: FileSystemDirectoryHandle }
    | { type: "look"; folder: FileSystemDirectoryHandle }
    | { type: "delete"; folder: FileSystemDirectoryHandle }
