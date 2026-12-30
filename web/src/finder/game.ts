// What the game can generate: stars, planet types and where each resource occurs.
// Planet data mirrors src/data/theme_proto.rs and can_have_vein in src/data/planet.rs.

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
    name: string
    /** Label under the picture in the picker. */
    short: string
    color: string
    group: "main" | "giant" | "remnant"
    /** Size in drawings, relative to a G star. */
    size: number
}

export const STARS: StarInfo[] = [
    ["O", "O star", "O", "#7fb0ff", "main", 1.18],
    ["B", "B star", "B", "#a8c8ff", "main", 1.12],
    ["A", "A star", "A", "#e4ecff", "main", 1.08],
    ["F", "F star", "F", "#fff2cf", "main", 1.04],
    ["G", "G star", "G", "#ffd76a", "main", 1],
    ["K", "K star", "K", "#ffad5a", "main", 0.94],
    ["M", "M star", "M", "#ff7f61", "main", 0.88],
    ["blueGiant", "Blue giant", "Blue", "#6c9cff", "giant", 1.4],
    ["whiteGiant", "White giant", "White", "#e4ecff", "giant", 1.4],
    ["yellowGiant", "Yellow giant", "Yellow", "#ffd76a", "giant", 1.4],
    ["redGiant", "Red giant", "Red", "#ff7f61", "giant", 1.4],
    ["whiteDwarf", "White dwarf", "White dwarf", "#ffffff", "remnant", 0.7],
    ["neutronStar", "Neutron star", "Neutron", "#bf9bff", "remnant", 0.7],
    ["blackHole", "Black hole", "Black hole", "#0b1622", "remnant", 1],
].map(
    ([kind, name, short, color, group, size]) =>
        ({ kind, name, short, color, group, size }) as StarInfo,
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
    name: string
    icon: string
    group: "common" | "rare" | "gas" | "ocean"
    /** How amounts are written; an ocean is either there or not. */
    unit: "ore" | "/s" | null
}

export const RESOURCES: ResourceInfo[] = [
    ["Iron", "Iron", "iron-ore", "common", "ore"],
    ["Copper", "Copper", "copper-ore", "common", "ore"],
    ["Silicium", "Silicon", "silicium-ore", "common", "ore"],
    ["Titanium", "Titanium", "titanium-ore", "common", "ore"],
    ["Stone", "Stone", "stone-ore", "common", "ore"],
    ["Coal", "Coal", "coal-ore", "common", "ore"],
    ["Oil", "Crude oil", "oil", "common", "/s"],
    ["Fireice", "Fire ice", "gas-hydrate", "rare", "ore"],
    ["Diamond", "Kimberlite", "diamond-ore", "rare", "ore"],
    ["Fractal", "Fractal silicon", "fractal-silica", "rare", "ore"],
    ["Crysrub", "Organic crystal", "crystal-rubber", "rare", "ore"],
    ["Grat", "Grating crystal", "grating-ore", "rare", "ore"],
    ["Bamboo", "Stalagmite", "bamboo-crystal", "rare", "ore"],
    ["Mag", "Unipolar magnet", "mono-mag-ore", "rare", "ore"],
    ["GasHydrogen", "Hydrogen", "hydrogen", "gas", "/s"],
    ["GasDeuterium", "Deuterium", "deuterium", "gas", "/s"],
    ["GasFireice", "Fire ice (gas)", "gas-hydrate", "gas", "/s"],
    ["Water", "Water", "water", "ocean", null],
    ["Sulfur", "Sulfuric acid", "sulphuric-acid", "ocean", null],
].map(
    ([key, name, file, group, unit]) =>
        ({ key, name, icon: icon(file!), group, unit }) as ResourceInfo,
)
export const resourceInfo = (key: ResourceKey) =>
    RESOURCES.find((r) => r.key === key)!

// ---------- planet types ----------

interface Theme {
    id: number
    /** Colours for the picture: ground (or sea) and pattern. */
    look: [string, string]
    /** Can it occur in the starting system? */
    start: boolean
    /** Only in the starting system. */
    birthOnly?: boolean
    has: ResourceKey[]
}

const W: ResourceKey = "Water"
const BASE: ResourceKey[] = ["Iron", "Copper", "Stone"]
const theme = (
    id: number,
    look: [string, string],
    start: boolean,
    has: ResourceKey[],
): Theme => ({ id, look, start, has })

const THEMES: Theme[] = [
    {
        ...theme(1, ["#4ba6ea", "#86cf5e"], true, [
            ...BASE,
            "Coal",
            "Oil",
            "Crysrub",
            W,
        ]),
        birthOnly: true,
    },
    theme(2, ["#f2884a", "#ffc68e"], true, ["GasHydrogen", "GasDeuterium"]),
    theme(3, ["#eabf62", "#fff1c8"], true, ["GasHydrogen", "GasDeuterium"]),
    theme(4, ["#5ccfdc", "#cdf5f8"], true, ["GasFireice", "GasHydrogen"]),
    theme(5, ["#6b9cf2", "#c8dcfd"], true, ["GasFireice", "GasHydrogen"]),
    theme(6, ["#f6ab4a", "#d9772c"], true, [
        ...BASE,
        "Titanium",
        "Coal",
        "Diamond",
    ]),
    theme(7, ["#b79c8c", "#f7f8fc"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Fireice",
        "Fractal",
    ]),
    theme(8, ["#34a65b", "#3fcac2"], false, [
        ...BASE,
        "Silicium",
        "Coal",
        "Oil",
        "Crysrub",
        "Bamboo",
        W,
    ]),
    theme(9, ["#6d2d2a", "#ff8b2c"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Diamond",
        "Fractal",
        "Grat",
    ]),
    theme(10, ["#daeffd", "#56ace8"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Fireice",
        "Fractal",
        "Grat",
        W,
    ]),
    theme(11, ["#dcc49c", "#b59c75"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Fireice",
        "Diamond",
        "Grat",
        "Bamboo",
    ]),
    theme(12, ["#c9824b", "#f0ca8e"], true, [
        ...BASE,
        "Silicium",
        "Coal",
        "Diamond",
        "Fractal",
        "Grat",
    ]),
    theme(13, ["#6a6068", "#ebdd3a"], false, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Sulfur",
    ]),
    theme(14, ["#df5a3e", "#4ea0e2"], false, [
        ...BASE,
        "Coal",
        "Oil",
        "Diamond",
        "Crysrub",
        "Bamboo",
        W,
    ]),
    theme(15, ["#a7db5d", "#77bf49"], false, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Oil",
        "Crysrub",
        "Bamboo",
        W,
    ]),
    theme(16, ["#3a84e0", "#f6d77a"], false, ["Coal", "Oil", "Bamboo", W]),
    theme(17, ["#3c3e4a", "#f6f2e7"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Diamond",
        "Grat",
    ]),
    theme(18, ["#58b3ee", "#f79cc3"], false, [
        ...BASE,
        "Silicium",
        "Coal",
        "Oil",
        "Crysrub",
        "Bamboo",
        W,
    ]),
    // Desert types may fill in for used-up ones, so 19 and 23 can start too.
    theme(19, ["#d8a283", "#9b6a52"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Diamond",
        "Fractal",
        "Grat",
    ]),
    theme(20, ["#f4e8ed", "#d8355a"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Fireice",
        "Diamond",
        "Grat",
    ]),
    theme(21, ["#e98ea7", "#ffd6e1"], false, ["GasHydrogen", "GasDeuterium"]),
    theme(22, ["#ecc54d", "#86bd43"], false, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Oil",
        "Crysrub",
        "Bamboo",
        W,
    ]),
    theme(23, ["#4d3b53", "#ff9c3a"], true, [
        "Iron",
        "Copper",
        "Titanium",
        "Coal",
        "Crysrub",
        "Grat",
    ]),
    theme(24, ["#a8bbf3", "#f7f9ff"], true, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Fireice",
        "Diamond",
        "Grat",
    ]),
    theme(25, ["#45b08e", "#a87ce2"], false, [
        ...BASE,
        "Silicium",
        "Titanium",
        "Coal",
        "Oil",
        "Fractal",
        "Crysrub",
        "Bamboo",
    ]),
]
export const themeInfo = (id: number) => THEMES.find((t) => t.id === id)!

/** A planet type as players know it: the game has several look-alike giants. */
export interface PlanetKind {
    name: string
    themes: number[]
    giant: boolean
    birthOnly: boolean
}
export const PLANET_GROUPS: { name: string; kinds: PlanetKind[] }[] = [
    {
        name: "Giants",
        kinds: [
            ["Gas giant", 2, 3, 21],
            ["Ice giant", 4, 5],
        ],
    },
    {
        name: "With life or ocean",
        kinds: [
            ["Mariterra", 1],
            ["Tropicana", 8],
            ["Prairiea", 15],
            ["Savanna", 22],
            ["Aquatica", 16],
            ["Sakura Ocean", 18],
            ["Crimsonis", 14],
            ["Pandora Swamp", 25],
        ],
    },
    {
        name: "Desert",
        kinds: [
            ["Gobi", 12],
            ["Scorchedia", 6],
            ["Desolus", 11],
            ["Halitum", 17],
            ["Geloterra", 7],
            ["Cyclonius", 19],
            ["Maroonfrost", 20],
            ["Onyxtopia", 23],
        ],
    },
    {
        name: "Ice and volcanic",
        kinds: [
            ["Glacieon", 10],
            ["Icefrostia", 24],
            ["Lava", 9],
            ["Sulfuria", 13],
        ],
    },
].map((g) => ({
    name: g.name,
    kinds: g.kinds.map(([name, ...themes]) => ({
        name: name as string,
        themes: themes as number[],
        giant: g.name === "Giants",
        birthOnly: themes[0] === 1,
    })),
}))
export const PLANET_KINDS = PLANET_GROUPS.flatMap((g) => g.kinds)

/** Resources a star adds to its rocky planets, on top of the planet type. */
const STAR_EXTRA: Partial<Record<StarKind, ResourceKey[]>> = {
    neutronStar: ["Mag"],
    blackHole: ["Mag"],
    whiteDwarf: ["Diamond", "Fractal", "Grat"],
}

/** Planet types that can occur, given the system. */
export function possibleKinds(start: boolean): PlanetKind[] {
    return PLANET_KINDS.filter((k) =>
        k.themes.some((id) => {
            const t = themeInfo(id)
            return start ? t.start : !t.birthOnly
        }),
    )
}

/** Resources that can occur on any of these planet types (none = any type). */
export function possibleResources(
    kinds: PlanetKind[],
    stars: StarKind[],
    start: boolean,
): Set<ResourceKey> {
    const from = kinds.length ? kinds : possibleKinds(start)
    const out = new Set<ResourceKey>()
    for (const k of from)
        for (const id of k.themes) for (const r of themeInfo(id).has) out.add(r)
    if (!start && from.some((k) => !k.giant)) {
        const kindsOfStar = stars.length
            ? stars
            : (Object.keys(STAR_EXTRA) as StarKind[])
        for (const s of kindsOfStar)
            for (const r of STAR_EXTRA[s] ?? []) out.add(r)
    }
    return out
}
