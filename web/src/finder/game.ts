// Stars, resources and planet types of the game. Planet data mirrors
// src/data/theme_proto.rs; what can occur where is in limits.ts.

const iconUrls = import.meta.glob<string>("./icons/*.png", {
    eager: true,
    import: "default",
    query: "?url",
})
const icon = (file: string) => iconUrls[`./icons/${file}.png`]!

// ---------- stars ----------

export type StarKind =
    | "O"
    | "B"
    | "A"
    | "F"
    | "G"
    | "K"
    | "M"
    | "blueGiant"
    | "whiteGiant"
    | "yellowGiant"
    | "redGiant"
    | "whiteDwarf"
    | "neutronStar"
    | "blackHole"

export interface StarInfo {
    kind: StarKind
    color: string
    group: "main" | "giant" | "remnant"
    /** Size in drawings, relative to a G star. */
    size: number
}

export const STARS: StarInfo[] = [
    ["O", "#7fb0ff", "main", 1.18],
    ["B", "#a8c8ff", "main", 1.12],
    ["A", "#e4ecff", "main", 1.08],
    ["F", "#fff2cf", "main", 1.04],
    ["G", "#ffd76a", "main", 1],
    ["K", "#ffad5a", "main", 0.94],
    ["M", "#ff7f61", "main", 0.88],
    ["blueGiant", "#6c9cff", "giant", 1.4],
    ["whiteGiant", "#e4ecff", "giant", 1.4],
    ["yellowGiant", "#ffd76a", "giant", 1.4],
    ["redGiant", "#ff7f61", "giant", 1.4],
    ["whiteDwarf", "#ffffff", "remnant", 0.7],
    ["neutronStar", "#bf9bff", "remnant", 0.7],
    ["blackHole", "#0b1622", "remnant", 1],
].map(
    ([kind, color, group, size]) => ({ kind, color, group, size }) as StarInfo,
)
export const starInfo = (kind: StarKind) => STARS.find((s) => s.kind === kind)!

// ---------- resources ----------

export type VeinKey =
    | "Iron"
    | "Copper"
    | "Silicium"
    | "Titanium"
    | "Stone"
    | "Coal"
    | "Oil"
    | "Fireice"
    | "Diamond"
    | "Fractal"
    | "Crysrub"
    | "Grat"
    | "Bamboo"
    | "Mag"
export type GasKey = "GasFireice" | "GasHydrogen" | "GasDeuterium"
export type OceanKey = "Water" | "Sulfur"
export type ResourceKey = VeinKey | GasKey | OceanKey

export interface ResourceInfo {
    key: ResourceKey
    icon: string
    group: "common" | "rare" | "gas" | "ocean"
    /** How amounts are written; an ocean is either there or not. */
    unit: "ore" | "/s" | null
}

export const RESOURCES: ResourceInfo[] = [
    ["Iron", "iron-ore", "common", "ore"],
    ["Copper", "copper-ore", "common", "ore"],
    ["Silicium", "silicium-ore", "common", "ore"],
    ["Titanium", "titanium-ore", "common", "ore"],
    ["Stone", "stone-ore", "common", "ore"],
    ["Coal", "coal-ore", "common", "ore"],
    ["Oil", "oil", "common", "/s"],
    ["Fireice", "gas-hydrate", "rare", "ore"],
    ["Diamond", "diamond-ore", "rare", "ore"],
    ["Fractal", "fractal-silica", "rare", "ore"],
    ["Crysrub", "crystal-rubber", "rare", "ore"],
    ["Grat", "grating-ore", "rare", "ore"],
    ["Bamboo", "bamboo-crystal", "rare", "ore"],
    ["Mag", "mono-mag-ore", "rare", "ore"],
    ["GasHydrogen", "hydrogen", "gas", "/s"],
    ["GasDeuterium", "deuterium", "gas", "/s"],
    ["GasFireice", "gas-hydrate", "gas", "/s"],
    ["Water", "water", "ocean", null],
    ["Sulfur", "sulphuric-acid", "ocean", null],
].map(
    ([key, file, group, unit]) =>
        ({ key, icon: icon(file!), group, unit }) as ResourceInfo,
)
export const resourceInfo = (key: ResourceKey) =>
    RESOURCES.find((r) => r.key === key)!

// ---------- planet types ----------

interface Theme {
    id: number
    /** Colours for the picture: ground (or sea) and pattern. */
    look: [string, string]
    /** Resources this type can have around an ordinary star. */
    has: ResourceKey[]
}

const W: ResourceKey = "Water"
const BASE: ResourceKey[] = ["Iron", "Copper", "Stone"]
const theme = (
    id: number,
    look: [string, string],
    has: ResourceKey[],
): Theme => ({ id, look, has })

const THEMES: Theme[] = [
    theme(1, ["#4ba6ea", "#86cf5e"], [...BASE, "Coal", "Oil", W]),
    theme(2, ["#f2884a", "#ffc68e"], ["GasHydrogen", "GasDeuterium"]),
    theme(3, ["#eabf62", "#fff1c8"], ["GasHydrogen", "GasDeuterium"]),
    theme(4, ["#5ccfdc", "#cdf5f8"], ["GasFireice", "GasHydrogen"]),
    theme(5, ["#6b9cf2", "#c8dcfd"], ["GasFireice", "GasHydrogen"]),
    theme(6, ["#f6ab4a", "#d9772c"], [...BASE, "Titanium", "Coal", "Diamond"]),
    theme(
        7,
        ["#b79c8c", "#f7f8fc"],
        [...BASE, "Silicium", "Titanium", "Coal", "Fireice", "Fractal"],
    ),
    theme(
        8,
        ["#34a65b", "#3fcac2"],
        [...BASE, "Silicium", "Coal", "Oil", "Crysrub", "Bamboo", W],
    ),
    theme(
        9,
        ["#6d2d2a", "#ff8b2c"],
        [...BASE, "Silicium", "Titanium", "Coal", "Diamond", "Fractal", "Grat"],
    ),
    theme(
        10,
        ["#daeffd", "#56ace8"],
        [
            ...BASE,
            "Silicium",
            "Titanium",
            "Coal",
            "Fireice",
            "Fractal",
            "Grat",
            W,
        ],
    ),
    theme(
        11,
        ["#dcc49c", "#b59c75"],
        [
            ...BASE,
            "Silicium",
            "Titanium",
            "Fireice",
            "Diamond",
            "Grat",
            "Bamboo",
        ],
    ),
    theme(
        12,
        ["#c9824b", "#f0ca8e"],
        [...BASE, "Silicium", "Coal", "Diamond", "Fractal", "Grat"],
    ),
    theme(
        13,
        ["#6a6068", "#ebdd3a"],
        [...BASE, "Silicium", "Titanium", "Coal", "Sulfur"],
    ),
    theme(
        14,
        ["#df5a3e", "#4ea0e2"],
        [...BASE, "Coal", "Oil", "Diamond", "Crysrub", "Bamboo", W],
    ),
    theme(
        15,
        ["#a7db5d", "#77bf49"],
        [
            ...BASE,
            "Silicium",
            "Titanium",
            "Coal",
            "Oil",
            "Crysrub",
            "Bamboo",
            W,
        ],
    ),
    theme(16, ["#3a84e0", "#f6d77a"], ["Coal", "Oil", "Bamboo", W]),
    theme(
        17,
        ["#3c3e4a", "#f6f2e7"],
        [...BASE, "Silicium", "Titanium", "Coal", "Diamond", "Grat"],
    ),
    theme(
        18,
        ["#58b3ee", "#f79cc3"],
        [...BASE, "Silicium", "Coal", "Oil", "Crysrub", "Bamboo", W],
    ),
    theme(
        19,
        ["#d8a283", "#9b6a52"],
        [...BASE, "Silicium", "Titanium", "Coal", "Diamond", "Fractal", "Grat"],
    ),
    theme(
        20,
        ["#f4e8ed", "#d8355a"],
        [...BASE, "Silicium", "Titanium", "Coal", "Fireice", "Diamond", "Grat"],
    ),
    theme(21, ["#e98ea7", "#ffd6e1"], ["GasHydrogen", "GasDeuterium"]),
    theme(
        22,
        ["#ecc54d", "#86bd43"],
        [
            ...BASE,
            "Silicium",
            "Titanium",
            "Coal",
            "Oil",
            "Crysrub",
            "Bamboo",
            W,
        ],
    ),
    theme(
        23,
        ["#4d3b53", "#ff9c3a"],
        ["Iron", "Copper", "Titanium", "Coal", "Crysrub", "Grat"],
    ),
    theme(
        24,
        ["#a8bbf3", "#f7f9ff"],
        [...BASE, "Silicium", "Titanium", "Coal", "Fireice", "Diamond", "Grat"],
    ),
    theme(
        25,
        ["#45b08e", "#a87ce2"],
        [
            ...BASE,
            "Silicium",
            "Titanium",
            "Coal",
            "Oil",
            "Fractal",
            "Crysrub",
            "Bamboo",
        ],
    ),
]
export const themeInfo = (id: number) => THEMES.find((t) => t.id === id)!

/** Planet types as players know them: the game has several look-alike giants.
 *  The ids are in saved cards, so they stay as they are in every language. */
const GROUPS = {
    giant: { "Gas giant": [2, 3, 21], "Ice giant": [4, 5] },
    life: {
        Mariterra: [1],
        Tropicana: [8],
        Prairiea: [15],
        Savanna: [22],
        Aquatica: [16],
        "Sakura Ocean": [18],
        Crimsonis: [14],
        "Pandora Swamp": [25],
    },
    desert: {
        Gobi: [12],
        Scorchedia: [6],
        Desolus: [11],
        Halitum: [17],
        Geloterra: [7],
        Cyclonius: [19],
        Maroonfrost: [20],
        Onyxtopia: [23],
    },
    extreme: { Glacieon: [10], Icefrostia: [24], Lava: [9], Sulfuria: [13] },
}
type KindGroup = keyof typeof GROUPS
type IdsOf<G> = G extends unknown ? keyof G : never
export type KindId = IdsOf<(typeof GROUPS)[KindGroup]>

export interface PlanetKind {
    id: KindId
    themes: number[]
    giant: boolean
}
export const PLANET_GROUPS = Object.entries(GROUPS).map(([group, kinds]) => ({
    group: group as KindGroup,
    kinds: Object.entries(kinds).map(
        ([id, themes]): PlanetKind => ({
            id: id as KindId,
            themes,
            giant: group === "giant",
        }),
    ),
}))
export const PLANET_KINDS = PLANET_GROUPS.flatMap((g) => g.kinds)
/** The types that can have moons. */
export const GIANT_KINDS = PLANET_KINDS.filter((k) => k.giant).map((k) => k.id)
export const kindOf = (id: KindId): PlanetKind =>
    PLANET_KINDS.find((k) => k.id === id)!
