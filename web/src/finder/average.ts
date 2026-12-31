// What an average system has, so that amounts of different resources can be put
// together: the rarer a resource is, the more its amount counts.
import { RESOURCES, ResourceKey, resourceInfo } from "./game"
import { INFINITE } from "./model"

/** With amounts: all systems of 10,522 random galaxies with 64 stars and 1×
 *  resources. With veins, for infinite resources: of 5,261 galaxies. */
const AVERAGE: Partial<Record<ResourceKey, [amount: number, veins: number]>> = {
    Iron: [89_520_000, 425.9],
    Copper: [94_120_000, 448.6],
    Silicium: [41_100_000, 203.8],
    Titanium: [85_970_000, 389.8],
    Stone: [56_430_000, 281.5],
    Coal: [11_970_000, 82.64],
    Oil: [33.66, 33.66],
    Fireice: [14_030_000, 73.6],
    Diamond: [6_430_000, 33.95],
    Fractal: [1_607_000, 8.927],
    Crysrub: [1_424_000, 8.918],
    Grat: [3_947_000, 23.23],
    Bamboo: [1_923_000, 13.97],
    Mag: [141_800, 1.367],
    GasHydrogen: [0.4244, 0.4244],
    GasDeuterium: [0.02995, 0.02995],
    GasFireice: [0.1776, 0.1776],
}
/** With the least resources everything is scarcer in its own way. */
const LEAST = { resources: 0.1, ore: 0.059, oil: 0.4027, gas: 0.8 }

function average(key: ResourceKey, resources: number) {
    const [amount, veins] = AVERAGE[key]!
    if (resources === INFINITE) return veins
    const { unit, group } = resourceInfo(key)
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

/** How many times more than in an average system it is. */
export const timesAverage = (key: ResourceKey, n: number, resources: number) =>
    n / average(key, resources)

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
