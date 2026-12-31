// What the game can never generate; how to say it is in lang/.
//
// A choice is locked only when no seed at all can have it. Rare is not
// impossible: when in doubt, a choice stays open. The numbers follow from
// src/data/star_planets.rs, planet.rs and galaxy_gen.rs and were compared with
// about 3 million generated galaxies.
import {
    KindId,
    PLANET_KINDS,
    ResourceKey,
    STARS,
    StarKind,
    kindOf,
    resourceInfo,
    starInfo,
    themeInfo,
} from "./game"
import { t } from "./lang"
import type { Carriers, PlanetRef, StarGroup, Where } from "./lang/types"
import type { Card, Range, Slot, Spec } from "./model"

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

// ---------- facts for the sentences ----------

/** All stars of a group together count as one thing. */
function groupsOf(at: Place[]): StarGroup[] {
    const out: StarGroup[] = []
    let rest = at.filter((k) => k !== "start") as StarKind[]
    for (const group of ["main", "giant"] as const) {
        const whole = STARS.filter((s) => s.group === group).map((s) => s.kind)
        if (whole.every((k) => rest.includes(k))) {
            out.push(group)
            rest = rest.filter((k) => !whole.includes(k))
        }
    }
    return [...out, ...rest]
}
const whereOf = (at: Place[]): Where =>
    at[0] === "start"
        ? "start"
        : at.length === ALL_STARS.length
          ? "all"
          : groupsOf(at)

/** Planet types that can have the resource at any of these places. */
const kindsWith = (key: ResourceKey, at: Place[]) =>
    PLANET_KINDS.filter((k) =>
        k.themes.some((t) =>
            at.some((p) => typesAt(p).includes(t) && has(t, key, p)),
        ),
    ).map((k) => k.id)
/** The rocky types that occur at any of these places. */
const rockyAt = (at: Place[]) =>
    PLANET_KINDS.filter(
        (k) =>
            !k.giant &&
            k.themes.some((t) => at.some((p) => typesAt(p).includes(t))),
    ).map((k) => k.id)

/** The same types; a long list is turned around. */
function carriers(key: ResourceKey, at: Place[]): Carriers {
    const kinds = kindsWith(key, at)
    const missing = rockyAt(at).filter((k) => !kinds.includes(k))
    return kinds.length > 7 && missing.length < 6
        ? { allBut: true, kinds: missing }
        : { allBut: false, kinds }
}

/** The resource does not exist at any of these places. */
const nowhere = (key: ResourceKey, at: Place[]) =>
    key === "Mag"
        ? t().limits.onlyMagnetStars
        : t().limits.resourceNever(
              key,
              whereOf(at),
              at[0] === "start" ? null : carriers(key, ALL_STARS),
          )

// ---------- checking one system ----------

interface Trouble {
    /** Same id = same trouble, even at another star. */
    id: string
    say: (at: Place[]) => string
    /** What the card wants; said when a star is locked because of it. */
    asks?: () => string
    /** Does the sentence say where it holds? Missing = yes, unless it is the
     *  same everywhere. */
    placed?: (at: Place[]) => boolean
}

const plus = (extra: number[], list: number[]) => [
    ...new Set([...extra, ...list]),
]
const meets = (a: number[], b: number[]) => a.some((x) => b.includes(x))
const wantedOf = (w: Spec["wanted"]) => Object.keys(w) as ResourceKey[]

const refTo = (s: Slot): PlanetRef => ({
    kinds: s.kinds,
    wanted: wantedOf(s.wanted),
})

/** Types the planet can still be, and what stands in its way. */
function checkSlot(
    s: Slot,
    at: Place,
    hasMoons: boolean,
): { types: number[]; bad: Trouble[] } {
    const L = LIMITS[at]
    const bad: Trouble[] = []
    const add = (
        what: string,
        say: Trouble["say"],
        placed?: Trouble["placed"],
    ) => bad.push({ id: `${s.id}:${what}`, say, placed })
    const wanted = wantedOf(s.wanted)
    const planet = refTo(s)
    const named = s.kinds.length
        ? s.kinds.flatMap((k) => kindOf(k).themes)
        : plus([], typesAt(at))

    let types = named.filter((t) => typesAt(at).includes(t))
    if (!types.length) {
        add("type", (here) => {
            if (named.includes(HOME)) return t().limits.onlyAtStart(planet)
            const others = rockyAt(here)
            return t().limits.typeNever(
                planet,
                whereOf(here),
                named.every(isGiantType) || others.length > 5 ? null : others,
            )
        })
        return { types, bad }
    }

    const rich = types.filter((t) => wanted.every((r) => has(t, r, at)))
    if (rich.length) types = rich
    else {
        const missing = wanted.filter((r) => !types.some((t) => has(t, r, at)))
        for (const r of missing) {
            const elsewhere = () =>
                ALL_STARS.some((p) =>
                    named.some((t) => typesAt(p).includes(t) && has(t, r, p)),
                )
            const never = (here: Place[]) =>
                !s.kinds.length || !kindsWith(r, here).length
            add(
                `has ${r}`,
                (here) =>
                    never(here)
                        ? nowhere(r, here)
                        : t().limits.typeLacks(
                              planet,
                              r,
                              elsewhere() ? whereOf(here) : "all",
                              carriers(r, here),
                          ),
                // The magnet has the same sentence everywhere.
                (here) => (never(here) ? r !== "Mag" : elsewhere()),
            )
        }
        if (!missing.length)
            add("mix", (here) => {
                if (s.kinds.length) return t().limits.typeLacksMix(planet)
                const anywhere = ALL_STARS.some((p) =>
                    typesAt(p).some((t) => wanted.every((r) => has(t, r, p))),
                )
                return t().limits.noPlanetHasMix(
                    wanted,
                    anywhere ? whereOf(here) : "all",
                )
            })
    }

    if (hasMoons) {
        if (!types.some(isGiantType))
            add("host", () => t().limits.onlyGiantsHaveMoons)
        types = types.filter(isGiantType)
    }

    const giantOnly = types.every(isGiantType)
    /** What made it a giant when its type is not said. */
    const only = s.kinds.length ? null : wanted
    const moon = s.around !== null
    if (moon && s.tidal) add("moon+lock", () => t().limits.moonNeverLocked)
    else if (moon) {
        if (!L.giants)
            add("moon", (here) => t().limits.noGiantToOrbit(whereOf(here)))
        else if (giantOnly) add("moon", () => t().limits.giantNeverMoon(only))
        else if (!meets(types, L.moon))
            add("moon", (here) => t().limits.neverMoon(planet, whereOf(here)))
        types = types.filter((t) => L.moon.includes(t))
    } else if (s.tidal) {
        if (giantOnly) add("lock", () => t().limits.giantNeverLocked(only))
        else if (!meets(types, L.lock))
            add("lock", (here) => t().limits.neverLocked(planet, whereOf(here)))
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
    const add = (id: string, say: Trouble["say"], asks?: Trouble["asks"]) =>
        out.push({ id, say, asks })
    const most = (here: Place[], pick: (l: Limits) => number) =>
        Math.max(...here.map((p) => pick(LIMITS[p])))

    const giants = sets.filter((t) => t.length && t.every(isGiantType)).length
    if (giants > L.giants)
        add(
            "giants",
            (here) =>
                t().limits.giants(
                    whereOf(here),
                    most(here, (l) => l.giants),
                ),
            () => t().limits.asks(giants),
        )
    const moons = Math.max(0, ...moonsOf.values())
    const crowded = L.giants > 0 && moons > L.moons
    if (crowded)
        add(
            "moons",
            (here) =>
                t().limits.moons(
                    whereOf(here),
                    most(here, (l) => l.moons),
                ),
            () => t().limits.asksMoons(moons),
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
            add(`climate ${giant}`, () =>
                t().limits.climate(refTo(hot), refTo(icy)),
            )
    }

    // Number of planets
    const fine = sets.every((t) => t.length)
    const least = fine
        ? smallest(v.slots, sets, at)
        : { planets: v.slots.length, rest: 1 }
    const implied = least.planets - v.slots.length
    const needed = Math.max(least.planets, v.planets, at === "start" ? 4 : 0)
    if (needed > L.planets[1])
        add(
            "count",
            (here) =>
                t().limits.planets(
                    whereOf(here),
                    most(here, (l) => l.planets[1]),
                    implied && least.planets === needed ? needed : null,
                ),
            () => t().limits.asks(needed),
        )
    else if (v.exactPlanets && v.planets) {
        if (v.planets < L.planets[0])
            add(
                "few",
                (here) =>
                    t().limits.fewestPlanets(
                        whereOf(here),
                        Math.min(...here.map((p) => LIMITS[p].planets[0])),
                    ),
                () => t().limits.asksExactly(v.planets),
            )
        else if (needed > v.planets)
            add("exact", () => t().limits.needsMorePlanets(needed))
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
            (here) => t().limits.firstIsRocky(whereOf(here)),
            () => t().limits.asksFirst,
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
            add("home", () => t().limits.startPlanets)
    }
    if (fine && !allDifferent(sets)) {
        const twice = v.slots
            .flatMap((s) => (s.kinds.length === 1 ? s.kinds : []))
            .find((k, i, all) => all.indexOf(k) !== i)
        add("twins", () =>
            t().limits.twins(twice && !kindOf(twice).giant ? twice : null),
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
            add(`full ${r}`, () => t().limits.allDescribed(r))
    }

    // More conditions; the margin allows for rounding.
    const m = v.more
    if (m.luminosity > L.light + 0.015)
        add(
            "light",
            (here) =>
                t().limits.luminosity(
                    whereOf(here),
                    most(here, (l) => l.light),
                ),
            () => t().limits.asks(m.luminosity),
        )
    if (m.dyson > L.sphere + 0.03)
        add(
            "sphere",
            (here) =>
                t().limits.dyson(
                    whereOf(here),
                    most(here, (l) => l.sphere),
                ),
            () => t().limits.asksRadius(m.dyson),
        )
    if (m.inDyson > L.inside)
        add(
            "inside",
            (here) =>
                t().limits.inDyson(
                    whereOf(here),
                    most(here, (l) => l.inside),
                ),
            () => t().limits.asks(m.inDyson),
        )
    const locked = Math.max(m.tidal, v.slots.filter((s) => s.tidal).length)
    if (locked > mostLocked(at))
        add(
            "locked",
            (here) =>
                t().limits.locked(
                    whereOf(here),
                    Math.max(...here.map(mostLocked)),
                ),
            () => t().limits.asks(locked),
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

/** The cards that do get their stars; the others are wrong by themselves and
 *  must not be blamed on the next one. */
const satisfied = (needs: Need[], starCount: number) =>
    needs.reduce<Need[]>(
        (kept, n) =>
            enoughStars([...kept, n], starCount) ? [...kept, n] : kept,
        [],
    )

const starsText = (need: Need, starCount: number, others: boolean) =>
    t().limits.galaxyStars(
        starCount < 64 ? starCount : null,
        need.classes.map((c) => [c, mostStars(c, starCount)]),
        others,
    )

// ---------- answers for the page ----------

/** A card together with what surrounds it. */
export interface Scene {
    card: Card
    /** Stars taken by the other cards. */
    others: Need[]
    links: LinkScene[]
    starCount: number
}
/** A card that must be so far from this one. */
interface LinkScene {
    /** null = it is the same card. */
    name: string | null
    range: Range
    /** How far it is from the start itself. */
    nearest: number
    farthest: number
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

/** The fewest sentences that cover the troubles at every place. `alone` = a
 *  single one covers them all, and it is about these places only. */
function explain(
    found: Map<Place, Trouble[]>,
    asks = false,
): { text: string; alone: boolean } {
    const left = new Map(found)
    const out: string[] = []
    let alone = false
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
        if (text === best.trouble.say(ALL_STARS)) return { text, alone: false }
        out.push(text)
        alone =
            best.at.length === found.size &&
            (best.trouble.placed?.(best.at) ?? true)
        if (asks && best.trouble.asks) out.push(best.trouble.asks())
        for (const at of best.at) left.delete(at)
    }
    return { text: t().join(out), alone }
}

/** Two systems and the start are a triangle: none of its sides is longer than
 *  the other two together. */
function linkProblems(links: LinkScene[], v: Spec): string[] {
    const far = v.maxDist ?? Infinity
    return links.flatMap(({ name, range, nearest, farthest }) => {
        const most = far + farthest
        const least = Math.max(v.minDist - farthest, nearest - far)
        return range.minDist > most
            ? t().limits.neverSoFar(name, most)
            : (range.maxDist ?? Infinity) < least
              ? t().limits.neverSoNear(name, least)
              : []
    })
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
            : [explain(found).text]
    }
    if (card.start) return []
    const need: Need = {
        count: card.count,
        classes: [...new Set((open as StarKind[]).map(classOf))],
    }
    if (enoughStars([...satisfied(others, starCount), need], starCount))
        return linkProblems(scene.links, v)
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
    const { text, alone } = explain(found)
    // The user may not have picked these stars: say where they come from.
    return alone && fit.length && fit.length < all.length
        ? t().join([text, t().limits.fitsOnly(groupsOf(fit))])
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
        return enoughStars([...satisfied(others, starCount), need], starCount)
            ? null
            : starsText(need, starCount, enoughStars([need], starCount))
    }
    // Troubles that every star has are not the fault of this one.
    const lists = ALL_STARS.map((p) => troubles(v, p).map((t) => t.id))
    const own = mine.filter((t) => !lists.every((l) => l.includes(t.id)))
    return own.length
        ? explain(new Map([[star as Place, own]]), true).text
        : null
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
