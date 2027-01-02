// What an average system has, so that amounts of different resources can be put
// together: the rarer a resource is, the more its amount counts.
import { RESOURCES, ResourceInfo, ResourceKey, resourceInfo } from "./game"
import { INFINITE } from "./model"

/** With amounts: all systems of 10,522 random galaxies with 64 stars and 1×
 *  resources. With veins, for infinite resources: of 5,261 galaxies. The last
 *  number is the share of systems that have the resource at all. Oceans are
 *  counted by planets. */
const AVERAGE: Record<
    ResourceKey,
    [amount: number, veins: number, share: number]
> = {
    Iron: [89_520_000, 425.9, 0.9992],
    Copper: [94_120_000, 448.6, 0.9992],
    Silicium: [41_100_000, 203.8, 0.995],
    Titanium: [85_970_000, 389.8, 0.9921],
    Stone: [56_430_000, 281.5, 0.9991],
    Coal: [11_970_000, 82.64, 0.9975],
    Oil: [33.66, 33.66, 0.3243],
    Fireice: [14_030_000, 73.6, 0.6715],
    Diamond: [6_430_000, 33.95, 0.5453],
    Fractal: [1_607_000, 8.927, 0.2638],
    Crysrub: [1_424_000, 8.918, 0.3037],
    Grat: [3_947_000, 23.23, 0.3873],
    Bamboo: [1_923_000, 13.97, 0.1916],
    Mag: [141_800, 1.367, 0.0312],
    GasHydrogen: [0.4244, 0.4244, 0.4781],
    GasDeuterium: [0.02995, 0.02995, 0.2986],
    GasFireice: [0.1776, 0.1776, 0.2058],
    Water: [0.6121, 0.6121, 0.5063],
    Sulfur: [0.4196, 0.4196, 0.4196],
}
/** With the least resources everything is scarcer in its own way. */
const LEAST = { resources: 0.1, ore: 0.059, oil: 0.4027, gas: 0.8 }

/** What one system has on average; all of them count. */
export function average(key: ResourceKey, resources: number) {
    const [amount, veins] = AVERAGE[key]
    if (resources === INFINITE) return veins
    const { unit, group } = resourceInfo(key)
    if (!unit) return amount
    if (resources === LEAST.resources)
        return (
            amount *
            (unit === "ore"
                ? LEAST.ore
                : group === "gas"
                  ? LEAST.gas
                  : LEAST.oil)
        )
    // Oil and gases are the same with any other setting.
    return unit === "ore" ? amount * resources : amount
}

/** Share of systems that have it. */
export const shareOf = (key: ResourceKey) => AVERAGE[key][2]
/** Only systems that have it count. */
export const averageWhereItIs = (key: ResourceKey, resources: number) =>
    average(key, resources) / shareOf(key)
/** How many times less of it there is than of the most common resource that is
 *  measured the same way; null = there is no other one. Crude oil and gases are
 *  both amounts per second, but they are not mined alike. */
export function rarity(key: ResourceKey, resources: number): number | null {
    const kind = (r: ResourceInfo) => (r.unit === "/s" ? r.group : r.unit)
    const same = RESOURCES.filter((r) => kind(r) === kind(resourceInfo(key)))
    if (same.length === 1) return null
    return (
        Math.max(...same.map((r) => average(r.key, resources))) /
        average(key, resources)
    )
}

/** How many times more than in an average system it is. For putting different
 *  resources together: one that few systems have counts more. */
const timesAverage = (key: ResourceKey, n: number, resources: number) =>
    n / average(key, resources)
/** The same, but only against systems that have it. For a resource alone, where
 *  the others would only make the average lower. */
export const timesWhereItIs = (
    key: ResourceKey,
    n: number,
    resources: number,
) => n / averageWhereItIs(key, resources)

const inGroups = (...groups: string[]) =>
    RESOURCES.filter((r) => groups.includes(r.group)).map((r) => r.key)
/** Resources that can be taken together. */
export const GROUPS = {
    ores: inGroups("common"),
    rare: inGroups("rare"),
    gases: inGroups("gas"),
}
export type Group = keyof typeof GROUPS
export type Sum = "total" | Group

/** All resources in the usual order, in lines. Oceans have no amount together. */
export const TABLE = (
    [
        ["common", "ores"],
        ["rare", "rare"],
        ["gas", "gases"],
        ["ocean", null],
    ] as const
).map(([group, sum]) => ({
    sum,
    list: RESOURCES.filter((r) => r.group === group),
}))

/** All pieces of a group together. Oil is an ore, but it has no pieces, only an
 *  amount for a second, so it is left out. */
export function piecesOf(group: Group, has: (key: ResourceKey) => number) {
    const { unit } = resourceInfo(GROUPS[group][0]!)
    return GROUPS[group]
        .filter((key) => resourceInfo(key).unit === unit)
        .reduce((sum, key) => sum + has(key), 0)
}

/** How many times more there is than in an average system. Within a group every
 *  resource has the same share; ores are one half of the total. Oceans have no
 *  amounts. */
export function compared(
    sum: Sum,
    has: (key: ResourceKey) => number,
    resources: number,
): number {
    const share = (keys: ResourceKey[]) =>
        keys.reduce(
            (sum, key) => sum + timesAverage(key, has(key), resources),
            0,
        ) / keys.length
    const { ores, rare, gases } = GROUPS
    return sum === "total"
        ? (share(ores) + share([...rare, ...gases])) / 2
        : share(GROUPS[sum])
}
