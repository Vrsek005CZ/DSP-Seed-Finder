// What the game can never generate, and how to say it.
//
// A choice is locked only when no seed at all can have it. Rare is not
// impossible: when in doubt, a choice stays open. The numbers follow from
// src/data/star_planets.rs, planet.rs and galaxy_gen.rs and were compared with
// about 3 million generated galaxies.
import {
    PLANET_KINDS,
    ResourceKey,
    STARS,
    StarKind,
    kindOf,
    resourceInfo,
    starInfo,
    themeInfo,
} from "./game"
import type { Card, Slot, Spec } from "./model"
import { listAnd, listOr, lower, plural, upper, withArticle } from "./words"

/** Where a system is: around a kind of star, or the starting system. */
type Place = StarKind | "start"

// ---------- the table ----------

// Planet types (theme ids) by the climate they need.
const HOT = [6, 12, 17, 19]
const COLD = [7, 11, 20]
const DESERT = [...HOT, ...COLD, 23]
const VOLCANIC = [9, 13]
const ICY = [10, 24]
const OCEAN = [8, 14, 15, 16, 18, 22, 25]
const ROCKY = [...DESERT, ...VOLCANIC, ...ICY, ...OCEAN]
const GIANTS = [2, 3, 21, 4, 5]
const HOME = 1

interface Limits {
    /** Fewest and most planets. */
    planets: [number, number]
    giants: number
    /** Moons of a single giant. */
    moons: number
    /** Planets inside the largest Dyson sphere. */
    inside: number
    light: number
    /** Largest Dyson sphere radius in AU. */
    sphere: number
    /** Planet types on an orbit around the star, around a giant, and
     *  tidally locked. */
    orbit: number[]
    moon: number[]
    lock: number[]
}

const limits = (
    planets: [number, number],
    [giants, moons, inside]: [number, number, number],
    [light, sphere]: [number, number],
    orbit: number[],
    moon: number[],
    lock: number[],
): Limits => ({
    planets,
    giants,
    moons,
    inside,
    light,
    sphere,
    orbit,
    moon,
    lock,
})

const ANY = [...ROCKY, ...GIANTS]
const DRY = [...DESERT, ...VOLCANIC]
const COOL = [...DESERT, ...ICY, ...OCEAN]
const HOT_MOON = [...HOT, ...VOLCANIC]
const FROZEN = [...COLD, ...ICY]

const LIMITS: Record<Place, Limits> = {
    O: limits([5, 6], [3, 5, 1], [2.51, 1.86], ANY, ROCKY, DRY),
    B: limits([4, 6], [3, 5, 1], [2.02, 1.6], ANY, ROCKY, [...DRY, ...OCEAN]),
    A: limits([3, 5], [2, 4, 1], [1.4, 1.19], ANY, ROCKY, [...DRY, ...OCEAN]),
    F: limits([3, 5], [2, 3, 1], [1.13, 0.88], ANY, ROCKY, [...DRY, ...OCEAN]),
    G: limits([3, 5], [2, 3, 1], [1.04, 0.65], ANY, ROCKY, ROCKY),
    K: limits([1, 5], [2, 3, 1], [0.97, 0.53], ANY, COOL, ROCKY),
    M: limits([1, 4], [1, 2, 1], [0.89, 0.48], ANY, COOL, ROCKY),
    blueGiant: limits(
        [1, 3],
        [1, 2, 0],
        [2.77, 5.97],
        [...DRY, ...GIANTS],
        HOT_MOON,
        DRY,
    ),
    whiteGiant: limits(
        [1, 3],
        [1, 2, 0],
        [1.63, 3.91],
        [...DRY, ...GIANTS],
        HOT_MOON,
        DRY,
    ),
    yellowGiant: limits(
        [1, 3],
        [1, 2, 0],
        [1.32, 2.9],
        [...DRY, ...GIANTS],
        HOT_MOON,
        DRY,
    ),
    redGiant: limits(
        [1, 3],
        [1, 2, 1],
        [1.13, 2.32],
        [...DRY, ...OCEAN, ...GIANTS],
        HOT_MOON,
        DRY,
    ),
    whiteDwarf: limits(
        [1, 2],
        [1, 1, 0],
        [0.45, 1.11],
        [...FROZEN, ...GIANTS],
        FROZEN,
        FROZEN,
    ),
    neutronStar: limits([1, 1], [0, 0, 0], [0.79, 2.16], ICY, [], ICY),
    blackHole: limits([1, 1], [0, 0, 0], [0.22, 1.64], ICY, [], ICY),
    start: limits(
        [4, 4],
        [1, 3, 1],
        [1.03, 0.62],
        [...DESERT, 9, ...ICY, 2, 3, 4, 5],
        [HOME, 6, 12, 17, ...COLD],
        [...DESERT, 9],
    ),
}
const ALL_STARS = STARS.map((s) => s.kind)
/** Here, when there are 4 planets or more, the first one is never a giant. */
const FIRST_ROCKY: Place[] = ["F", "G", "K", "M"]

/** Only the four inner orbits can be tidally locked. In the starting system
 *  two of the four planets are the home planet and its giant. */
const mostLocked = (at: Place) =>
    at === "start" ? 2 : Math.min(4, LIMITS[at].planets[1])

/** Ores a star adds to its rocky planets, on top of the planet type. */
const STAR_EXTRA: Partial<Record<Place, ResourceKey[]>> = {
    neutronStar: ["Mag"],
    blackHole: ["Mag"],
    whiteDwarf: ["Diamond", "Fractal", "Grat"],
}

const isGiantType = (theme: number) => GIANTS.includes(theme)
const typesAt = (at: Place) => [...LIMITS[at].orbit, ...LIMITS[at].moon]

/** Can this planet type have the resource here? */
function has(theme: number, key: ResourceKey, at: Place): boolean {
    const usual = themeInfo(theme).has.includes(key)
    if (at === "start" && resourceInfo(key).group === "rare")
        return key === "Fireice" ? usual : key === "Bamboo" && theme === 11
    return usual || (!isGiantType(theme) && !!STAR_EXTRA[at]?.includes(key))
}

// ---------- names ----------

const nameStars = (at: Place[]) => {
    const names: string[] = []
    let rest = at.filter((k) => k !== "start") as StarKind[]
    for (const [group, name] of [
        ["main", "a main-sequence star"],
        ["giant", "a giant star"],
    ]) {
        const whole = STARS.filter((s) => s.group === group).map((s) => s.kind)
        if (whole.every((k) => rest.includes(k))) {
            names.push(name!)
            rest = rest.filter((k) => !whole.includes(k))
        }
    }
    return listOr([
        ...names,
        ...rest.map((k) => withArticle(lower(starInfo(k).name))),
    ])
}
const everywhere = (at: Place[]) => at.length === ALL_STARS.length
/** Subject of a sentence: "A black hole", "No system", "The starting system" */
const systemName = (at: Place[]) =>
    at[0] === "start"
        ? "The starting system"
        : everywhere(at)
          ? "A system"
          : upper(nameStars(at))
/** " around a black hole"; empty when it holds for every star. */
const where = (at: Place[]) =>
    at[0] === "start"
        ? " in the starting system"
        : everywhere(at)
          ? ""
          : ` around ${nameStars(at)}`

const kindText = (name: string) =>
    kindOf(name).giant ? withArticle(lower(name)) : name
const resourceText = (key: ResourceKey) => lower(resourceInfo(key).name)

/** Planet types that can have the resource at any of these places. */
const carriers = (key: ResourceKey, at: Place[]) =>
    PLANET_KINDS.filter((k) =>
        k.themes.some((t) =>
            at.some((p) => typesAt(p).includes(t) && has(t, key, p)),
        ),
    ).map((k) => k.name)

/** "Tropicana, Savanna or Aquatica"; long lists are turned around. */
function carriersText(key: ResourceKey, at: Place[]) {
    const names = carriers(key, at)
    const rocky = PLANET_KINDS.filter(
        (k) =>
            !k.giant &&
            k.themes.some((t) => at.some((p) => typesAt(p).includes(t))),
    ).map((k) => k.name)
    const missing = rocky.filter((n) => !names.includes(n))
    if (names.length > 7 && missing.length < 6)
        return missing.length
            ? `a rocky planet other than ${listOr(missing)}`
            : "a rocky planet"
    return listOr(names.map(kindText))
}

/** The resource does not exist at any of these places. */
function nowhere(key: ResourceKey, at: Place[]): string {
    const name = resourceInfo(key).name
    if (key === "Mag")
        return "Unipolar magnet exists only around a neutron star or a black hole."
    if (at[0] === "start") return `${name} never occurs${where(at)}.`
    return `${name} never occurs${where(at)}. It needs ${carriersText(key, ALL_STARS)}, and ${carriers(key, ALL_STARS).length > 1 ? "none of these occurs" : "that never occurs"} there.`
}

// ---------- checking one system ----------

interface Trouble {
    /** Same id = same trouble, even at another star. */
    id: string
    say: (at: Place[]) => string
    /** What the card wants; said when a star is locked because of it. */
    asks?: string
}

const plus = (extra: number[], list: number[]) => [
    ...new Set([...extra, ...list]),
]
const meets = (a: number[], b: number[]) => a.some((x) => b.includes(x))
const wantedOf = (w: Spec["wanted"]) => Object.keys(w) as ResourceKey[]

/** "Lava or Sulfuria", "a planet with sulfuric acid" */
const slotText = (s: Slot) =>
    s.kinds.length
        ? listOr(s.kinds.map(kindText))
        : `a planet with ${listAnd(wantedOf(s.wanted).map(resourceText))}`

/** Types the planet can still be, and what stands in its way. */
function checkSlot(
    s: Slot,
    at: Place,
    hasMoons: boolean,
): { types: number[]; bad: Trouble[] } {
    const L = LIMITS[at]
    const bad: Trouble[] = []
    const add = (what: string, say: Trouble["say"], asks?: string) =>
        bad.push({ id: `${s.id}:${what}`, say, asks })
    const wanted = wantedOf(s.wanted)
    const names = listOr(s.kinds.map(kindText))
    const named = s.kinds.length
        ? s.kinds.flatMap((k) => kindOf(k).themes)
        : plus([], typesAt(at))

    let types = named.filter((t) => typesAt(at).includes(t))
    if (!types.length) {
        add("type", (here) => {
            if (named.includes(HOME))
                return `${upper(names)} occurs only in the starting system.`
            const never = `${upper(names)} never occurs${where(here)}.`
            const left = PLANET_KINDS.filter(
                (k) =>
                    !k.giant &&
                    k.themes.some((t) =>
                        here.some((p) => typesAt(p).includes(t)),
                    ),
            ).map((k) => k.name)
            if (named.every(isGiantType)) return never
            return left.length < 6
                ? `${never} The only rocky types there are ${listAnd(left)}.`
                : never
        })
        return { types, bad }
    }

    const rich = types.filter((t) => wanted.every((r) => has(t, r, at)))
    if (rich.length) types = rich
    else {
        const missing = wanted.filter((r) => !types.some((t) => has(t, r, at)))
        for (const r of missing)
            add(`has ${r}`, (here) => {
                if (!carriers(r, here).length) return nowhere(r, here)
                const elsewhere = ALL_STARS.some((p) =>
                    named.some((t) => typesAt(p).includes(t) && has(t, r, p)),
                )
                return s.kinds.length
                    ? `${upper(names)} never has ${resourceText(r)}${elsewhere ? where(here) : ""}. It needs ${carriersText(r, here)}.`
                    : nowhere(r, here)
            })
        if (!missing.length)
            add("mix", (here) => {
                const all = listAnd(wanted.map(resourceText))
                const anywhere = ALL_STARS.some((p) =>
                    typesAt(p).some((t) => wanted.every((r) => has(t, r, p))),
                )
                return s.kinds.length
                    ? `${upper(names)} never has ${all} together.`
                    : `No planet${anywhere ? where(here) : ""} has ${all} together.`
            })
    }

    if (hasMoons) {
        if (!types.some(isGiantType))
            add(
                "host",
                () =>
                    "Only giant planets have moons, and this one has some on this card.",
            )
        types = types.filter(isGiantType)
    }

    const subject = s.kinds.length
        ? upper(names)
        : wanted.length
          ? `A planet with ${listAnd(wanted.map(resourceText))}`
          : "A planet"
    const giantOnly = types.every(isGiantType)
    // "Giant" alone could also mean a giant star.
    const giantsNever = (what: string) =>
        s.kinds.length
            ? `Giant planets ${what}.`
            : `Only a giant planet has ${listAnd(wanted.map(resourceText))}, and giant planets ${what}.`
    const moon = s.around !== null
    if (moon && s.tidal)
        add(
            "moon+lock",
            () =>
                "A planet that orbits a giant planet is never tidally locked.",
        )
    else if (moon) {
        if (!L.giants)
            add(
                "moon",
                (here) =>
                    `${systemName(here)} never has a giant planet to orbit.`,
            )
        else if (giantOnly)
            add("moon", () =>
                giantsNever("orbit the star, never another giant"),
            )
        else if (!meets(types, L.moon))
            add(
                "moon",
                (here) =>
                    `${subject} never orbits a giant planet${where(here)}.`,
            )
        types = types.filter((t) => L.moon.includes(t))
    } else if (s.tidal) {
        if (giantOnly)
            add("lock", () => giantsNever("are never tidally locked"))
        else if (!meets(types, L.lock))
            add(
                "lock",
                (here) => `${subject} is never tidally locked${where(here)}.`,
            )
        types = types.filter((t) => L.lock.includes(t))
    }
    return { types, bad }
}

/** Gives every planet its own type; false when there are not enough. */
function allDifferent(sets: number[][]): boolean {
    const taken = new Map<number, number>()
    const place = (i: number, seen: Set<number>): boolean =>
        sets[i]!.some((t) => {
            if (seen.has(t)) return false
            seen.add(t)
            const other = taken.get(t)
            if (other !== undefined && !place(other, seen)) return false
            taken.set(t, i)
            return true
        })
    return sets.every((_, i) => place(i, new Set()))
}

/**
 * The smallest system with everything that is described: every giant has at
 * least one moon and some types occur only as moons. `rest` = planets that
 * are neither giants nor moons in it.
 */
function smallest(
    slots: Slot[],
    sets: number[][],
    at: Place,
): { planets: number; rest: number } {
    const L = LIMITS[at]
    const all = slots.map((s, i) => ({ s, types: sets[i]! }))
    const giants = all.filter(({ types }) => types.every(isGiantType))
    const free = all.filter(
        ({ s, types }) => s.around === null && !types.every(isGiantType),
    )
    const moonOnly = free.filter(
        ({ types }) => !types.some((t) => L.orbit.includes(t)),
    ).length
    // A moon without a giant: one of the others is it, or one more planet.
    const missing = moonOnly && !giants.length ? 1 : 0
    const inside =
        missing && free.some(({ types }) => types.some(isGiantType)) ? 1 : 0
    const bare =
        missing +
        giants.filter((g) => !slots.some((s) => s.around === g.s.id)).length
    const canBeMoon = free.filter(
        ({ s, types }) => !s.tidal && meets(types, L.moon),
    ).length
    const moons = Math.max(moonOnly, Math.min(bare, canBeMoon))
    return {
        planets: slots.length + missing - inside + Math.max(0, bare - moons),
        rest: free.length - inside - moons,
    }
}

/** Everything that keeps such a system from existing around this star. */
function troubles(v: Spec, at: Place): Trouble[] {
    const L = LIMITS[at]
    /** Number of moons by giant. */
    const moonsOf = new Map<number, number>()
    for (const { around } of v.slots)
        if (around !== null) moonsOf.set(around, (moonsOf.get(around) ?? 0) + 1)
    const checked = v.slots.map((s) => checkSlot(s, at, moonsOf.has(s.id)))
    const out = checked.flatMap((c) => c.bad)
    const sets = checked.map((c) => c.types)
    const add = (id: string, say: Trouble["say"], asks?: string) =>
        out.push({ id, say, asks })
    const most = (here: Place[], pick: (l: Limits) => number) =>
        Math.max(...here.map((p) => pick(LIMITS[p])))

    const giants = sets.filter((t) => t.length && t.every(isGiantType)).length
    if (giants > L.giants)
        add(
            "giants",
            (here) => {
                const n = most(here, (l) => l.giants)
                return n
                    ? `${systemName(here)} has at most ${plural(n, "giant planet")}.`
                    : `${systemName(here)} never has a giant planet.`
            },
            `This card asks for ${giants}.`,
        )
    const moons = Math.max(0, ...moonsOf.values())
    const crowded = L.giants > 0 && moons > L.moons
    if (crowded)
        add(
            "moons",
            (here) =>
                `A giant planet${where(here)} has at most ${plural(
                    most(here, (l) => l.moons),
                    "moon",
                )}.`,
            `One on this card has ${moons}.`,
        )
    // Moons of one giant are equally far from the star.
    for (const giant of moonsOf.keys()) {
        const only = (list: number[]) =>
            v.slots.find(
                (s, i) =>
                    s.around === giant &&
                    sets[i]!.length &&
                    sets[i]!.every((t) => list.includes(t)),
            )
        const hot = only(VOLCANIC)
        const icy = only(ICY)
        if (hot && icy)
            add(
                `climate ${giant}`,
                () =>
                    `${upper(slotText(hot))} and ${slotText(icy)} never orbit the same giant planet. All its moons are equally far from the star, but one of these needs heat and the other one cold.`,
            )
    }

    // Number of planets
    const fine = sets.every((t) => t.length)
    const least = fine
        ? smallest(v.slots, sets, at)
        : { planets: v.slots.length, rest: 1 }
    const implied = least.planets - v.slots.length
    const needed = Math.max(least.planets, v.planets, at === "start" ? 4 : 0)
    const countText = (here: Place[]) => {
        const n = most(here, (l) => l.planets[1])
        const usual =
            here[0] === "start"
                ? "The starting system always has 4 planets."
                : n === 1
                  ? `${systemName(here)} has a single planet.`
                  : `${systemName(here)} has at most ${n} planets.`
        return implied && least.planets === needed
            ? `${usual} This card would need ${needed}, because every giant planet has a moon and every moon has its giant.`
            : usual
    }
    if (needed > L.planets[1])
        add("count", countText, `This card asks for ${needed}.`)
    else if (v.exactPlanets && v.planets) {
        if (v.planets < L.planets[0])
            add(
                "few",
                (here) =>
                    `${systemName(here)} always has at least ${Math.min(...here.map((p) => LIMITS[p].planets[0]))} planets.`,
                `This card asks for exactly ${v.planets}.`,
            )
        else if (needed > v.planets)
            add(
                "exact",
                () =>
                    `The planets on this card need a system with at least ${needed}, because every giant planet has a moon and every moon has its giant.`,
            )
    }
    if (
        FIRST_ROCKY.includes(at) &&
        !crowded &&
        !least.rest &&
        least.planets >= 4 &&
        needed === least.planets &&
        (v.exactPlanets || needed === L.planets[1])
    )
        add(
            "first",
            (here) =>
                `With 4 or more planets${where(here)}, the one closest to the star is never a giant or a moon.`,
            "This card leaves no planet for that place.",
        )
    if (at === "start" && fine) {
        // Mariterra and its giant are always there, two planets are left.
        const home = sets.map((t) => t.includes(HOME))
        const giant = sets.map((t) => t.some(isGiantType))
        const both = v.slots.filter((_, i) => home[i] || giant[i]).length
        const kept = Math.min(
            +home.includes(true) + +giant.includes(true),
            both,
        )
        if (v.slots.length - kept > 2)
            add(
                "home",
                () =>
                    "The starting system always has 4 planets: Mariterra, the giant it orbits and only two more.",
            )
    }
    if (fine && !allDifferent(sets)) {
        const twice = v.slots
            .flatMap((s) => (s.kinds.length === 1 ? s.kinds : []))
            .find((k, i, all) => all.indexOf(k) !== i)
        add("twins", () =>
            twice && !kindOf(twice).giant
                ? `One system never has two planets of the same type, and ${twice} is already on this card.`
                : "One system never has two planets of the same type.",
        )
    }

    // Resources anywhere in the system
    const full = v.slots.length >= (v.exactPlanets ? v.planets : L.planets[1])
    for (const r of wantedOf(v.wanted)) {
        if (!typesAt(at).some((t) => has(t, r, at)))
            add(`system ${r}`, (here) => nowhere(r, here))
        else if (
            fine &&
            full &&
            !sets.some((t) => t.some((x) => has(x, r, at)))
        )
            add(
                `full ${r}`,
                () =>
                    `All planets of this system are already described and none of them can have ${resourceText(r)}.`,
            )
    }

    // More conditions; the margin allows for rounding.
    const m = v.more
    if (m.luminosity > L.light + 0.015)
        add(
            "light",
            (here) =>
                `The luminosity${where(here)} never exceeds ${most(here, (l) => l.light)}.`,
            `This card asks for ${m.luminosity}.`,
        )
    if (m.dyson > L.sphere + 0.03)
        add(
            "sphere",
            (here) =>
                `The largest Dyson sphere${where(here)} has a radius of ${most(here, (l) => l.sphere)} AU.`,
            `This card asks for ${m.dyson} AU.`,
        )
    if (m.inDyson > L.inside)
        add(
            "inside",
            (here) =>
                most(here, (l) => l.inside)
                    ? `A Dyson sphere${where(here)} never holds more than one planet.`
                    : `A Dyson sphere${where(here)} never reaches any planet.`,
            `This card asks for ${m.inDyson}.`,
        )
    const locked = Math.max(m.tidal, v.slots.filter((s) => s.tidal).length)
    if (locked > mostLocked(at))
        add(
            "locked",
            (here) =>
                `At most ${plural(Math.max(...here.map(mostLocked)), "planet")} can be tidally locked${where(here)}.`,
            `This card asks for ${locked}.`,
        )
    return out
}

// ---------- the whole galaxy ----------

type StarClass = "main" | "giant" | "whiteDwarf" | "neutronStar" | "blackHole"
const classOf = (k: StarKind): StarClass => {
    const { group } = starInfo(k)
    return group === "remnant" ? (k as StarClass) : group
}
/** How many of these stars a galaxy of this size can have. */
const mostStars = (c: StarClass, starCount: number) =>
    ({
        main: Infinity,
        giant: starCount < 47 ? 2 : 3,
        whiteDwarf: starCount < 38 ? 1 : 2,
        neutronStar: 1,
        blackHole: 1,
    })[c]

/** What one card takes from the galaxy: this many stars of these classes. */
interface Need {
    classes: StarClass[]
    count: number
}

/** Can every card have its own stars? */
function enoughStars(needs: Need[], starCount: number): boolean {
    const units = needs
        .filter((n) => n.classes.length && !n.classes.includes("main"))
        .flatMap((n) => Array.from({ length: n.count }, () => n.classes))
    const taken = new Map<StarClass, number[]>()
    const place = (i: number, seen: Set<StarClass>): boolean =>
        units[i]!.some((c) => {
            if (seen.has(c)) return false
            seen.add(c)
            const now = taken.get(c) ?? []
            if (now.length < mostStars(c, starCount)) {
                taken.set(c, [...now, i])
                return true
            }
            const moved = now.findIndex((j) => place(j, seen))
            if (moved < 0) return false
            const rest = taken.get(c)!.filter((j) => j !== now[moved])
            taken.set(c, [...rest, i])
            return true
        })
    return units.every((_, i) => place(i, new Set()))
}

function starsText(need: Need, starCount: number, others: boolean): string {
    const names = need.classes.map((c) => {
        const n = mostStars(c, starCount)
        const name =
            c === "giant" ? "giant star" : lower(starInfo(c as StarKind).name)
        return n === 1 ? `one ${name}` : `${n} ${name}s`
    })
    const few = need.classes.every((c) => mostStars(c, starCount) === 1)
    return `A galaxy${starCount < 64 ? ` of ${starCount} stars` : ""} has ${few ? "only" : "at most"} ${listAnd(names)}${others ? ", and other cards already ask for that" : ""}.`
}

// ---------- answers for the page ----------

/** A card together with what surrounds it. */
export interface Scene {
    card: Card
    /** Stars taken by the other cards. */
    others: Need[]
    starCount: number
}

const places = (c: Card, v: Spec): Place[] =>
    c.start ? ["start"] : v.stars.length ? v.stars : ALL_STARS
const fitting = (c: Card, v: Spec) =>
    places(c, v).filter((p) => !troubles(v, p).length)

/** Stars the card takes, whichever of its alternatives is used. */
export const needOf = (c: Card): Need => ({
    count: c.count,
    classes: c.start
        ? []
        : [
              ...new Set(
                  c.variants.flatMap((v) =>
                      (fitting(c, v) as StarKind[]).map(classOf),
                  ),
              ),
          ],
})

/** The fewest sentences that cover the troubles at every place. */
function explain(found: Map<Place, Trouble[]>, asks = false): string {
    const left = new Map(found)
    const out: string[] = []
    while (left.size && out.length < 3) {
        const by = new Map<string, { trouble: Trouble; at: Place[] }>()
        for (const [at, list] of left)
            for (const t of list)
                by.get(t.id)?.at.push(at) ??
                    by.set(t.id, { trouble: t, at: [at] })
        const best = [...by.values()].reduce((a, b) =>
            b.at.length > a.at.length ? b : a,
        )
        const text = best.trouble.say(best.at)
        // A rule that holds everywhere needs no list of special cases.
        if (text === best.trouble.say(ALL_STARS)) return text
        out.push(text)
        if (asks && best.trouble.asks) out.push(best.trouble.asks)
        for (const at of best.at) left.delete(at)
    }
    return out.join(" ")
}

/** Why no seed can satisfy this variant of the card; empty = it can happen. */
export function problems(scene: Scene, v: Spec): string[] {
    const { card, others, starCount } = scene
    const found = new Map(places(card, v).map((p) => [p, troubles(v, p)]))
    const lists = [...found.values()]
    const open = [...found.keys()].filter((p) => !found.get(p)!.length)
    if (!open.length) {
        const shared = lists[0]!.filter((t) =>
            lists.every((l) => l.some((x) => x.id === t.id)),
        )
        return shared.length
            ? shared.map((t) => t.say([...found.keys()]))
            : [explain(found)]
    }
    if (card.start) return []
    const need: Need = {
        count: card.count,
        classes: [...new Set((open as StarKind[]).map(classOf))],
    }
    if (enoughStars([...others, need], starCount)) return []
    return [starsText(need, starCount, enoughStars([need], starCount))]
}

/**
 * Why a change is impossible, or null when it is fine. `before` is the card
 * without the choice in question, `after` is the card with it.
 */
export function whyNot(scene: Scene, before: Spec, after: Spec): string | null {
    const { card, others, starCount } = scene
    const all = places(card, after)
    const open = all.filter((p) => !troubles(after, p).length)
    if (open.length) {
        if (card.start) return null
        const need = (v: Spec): Need => ({
            count: card.count,
            classes: [
                ...new Set((fitting(card, v) as StarKind[]).map(classOf)),
            ],
        })
        const now = need(after)
        return enoughStars([...others, now], starCount) ||
            !enoughStars([...others, need(before)], starCount)
            ? null
            : starsText(now, starCount, true)
    }
    const fit = all.filter((p) => !troubles(before, p).length)
    const found = new Map<Place, Trouble[]>()
    for (const p of fit.length ? fit : all) {
        const old = new Set(troubles(before, p).map((t) => t.id))
        const fresh = troubles(after, p).filter((t) => !old.has(t.id))
        // Already broken there in the same way: this choice is not to blame.
        if (!fresh.length) return null
        found.set(p, fresh)
    }
    // One reason that holds for every star says it best.
    const everyone = all.map((p) => troubles(after, p).map((t) => t.id))
    const general = [...found.values()][0]!.find((t) =>
        everyone.every((ids) => ids.includes(t.id)),
    )
    if (general) return general.say(all)
    const text = explain(found)
    // The user may not have picked these stars: say where they come from.
    return fit.length < all.length && text.includes(nameStars(fit))
        ? `${text} The rest of this card fits only ${nameStars(fit)}.`
        : text
}

/** Why this star cannot carry what the card asks for. */
export function whyNotStar(
    scene: Scene,
    v: Spec,
    star: StarKind,
): string | null {
    const { card, others, starCount } = scene
    const mine = troubles(v, star)
    if (!mine.length) {
        const need: Need = { count: card.count, classes: [classOf(star)] }
        return enoughStars([...others, need], starCount)
            ? null
            : starsText(need, starCount, enoughStars([need], starCount))
    }
    // Troubles that every star has are not the fault of this one.
    const lists = ALL_STARS.map((p) => troubles(v, p).map((t) => t.id))
    const own = mine.filter((t) => !lists.every((l) => l.includes(t.id)))
    return own.length ? explain(new Map([[star as Place, own]]), true) : null
}

/** Why there cannot be one more card with these stars. */
export function whyNotCard(
    needs: Need[],
    need: Need,
    starCount: number,
): string | null {
    return enoughStars([...needs, need], starCount) ||
        !enoughStars(needs, starCount)
        ? null
        : starsText(need, starCount, true)
}
export const needOfStars = (stars: StarKind[], count = 1): Need => ({
    count,
    classes: [...new Set((stars.length ? stars : ALL_STARS).map(classOf))],
})
