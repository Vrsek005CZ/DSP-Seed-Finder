// Everything the page says, in English. Other languages are files like this one;
// index.ts says how to add them.
//
// Sentences are functions that get facts (see types.ts), not pieces of text, so
// that every language can order and inflect them in its own way.
import { KindId, ResourceKey, StarKind, kindOf, resourceInfo } from "../game"
import type { SeedRange } from "../seeds"
import { eachOnce, writeAmount } from "./tools"
import type {
    Amounts,
    CardFacts,
    Carriers,
    ImportFacts,
    LinkFacts,
    PlanetFacts,
    PlanetRef,
    StarGroup,
    SystemFacts,
    Where,
    Wish,
} from "./types"

// ---------- names ----------

/** `short` is the label under the picture. */
const stars: Record<StarKind, { name: string; short: string }> = {
    O: { name: "O star", short: "O" },
    B: { name: "B star", short: "B" },
    A: { name: "A star", short: "A" },
    F: { name: "F star", short: "F" },
    G: { name: "G star", short: "G" },
    K: { name: "K star", short: "K" },
    M: { name: "M star", short: "M" },
    blueGiant: { name: "Blue giant", short: "Blue" },
    whiteGiant: { name: "White giant", short: "White" },
    yellowGiant: { name: "Yellow giant", short: "Yellow" },
    redGiant: { name: "Red giant", short: "Red" },
    whiteDwarf: { name: "White dwarf", short: "White dwarf" },
    neutronStar: { name: "Neutron star", short: "Neutron" },
    blackHole: { name: "Black hole", short: "Black hole" },
}
const resources: Record<ResourceKey, string> = {
    Iron: "Iron",
    Copper: "Copper",
    Silicium: "Silicon",
    Titanium: "Titanium",
    Stone: "Stone",
    Coal: "Coal",
    Oil: "Crude oil",
    Fireice: "Fire ice",
    Diamond: "Kimberlite",
    Fractal: "Fractal silicon",
    Crysrub: "Organic crystal",
    Grat: "Grating crystal",
    Bamboo: "Stalagmite",
    Mag: "Unipolar magnet",
    GasHydrogen: "Hydrogen",
    GasDeuterium: "Deuterium",
    GasFireice: "Fire ice (gas)",
    Water: "Water",
    Sulfur: "Sulfuric acid",
}
const kinds: Record<KindId, string> = {
    "Gas giant": "Gas giant",
    "Ice giant": "Ice giant",
    Mariterra: "Mariterra",
    Tropicana: "Tropicana",
    Prairiea: "Prairiea",
    Savanna: "Savanna",
    Aquatica: "Aquatica",
    "Sakura Ocean": "Sakura Ocean",
    Crimsonis: "Crimsonis",
    "Pandora Swamp": "Pandora Swamp",
    Gobi: "Gobi",
    Scorchedia: "Scorchedia",
    Desolus: "Desolus",
    Halitum: "Halitum",
    Geloterra: "Geloterra",
    Cyclonius: "Cyclonius",
    Maroonfrost: "Maroonfrost",
    Onyxtopia: "Onyxtopia",
    Glacieon: "Glacieon",
    Icefrostia: "Icefrostia",
    Lava: "Lava",
    Sulfuria: "Sulfuria",
}
const amounts: Amounts = {
    steps: [
        [1e9, "B", 2],
        [1e6, "M", 2],
        [1e3, "k", 1],
    ],
    perSecond: "/s",
}

// ---------- grammar ----------

const list = (names: string[], last: string) =>
    names.length < 2
        ? (names[0] ?? "")
        : `${names.slice(0, -1).join(", ")} ${last} ${names[names.length - 1]}`
const listOr = (names: string[]) => list(names, "or")
const listAnd = (names: string[]) => list(names, "and")

/** "Neutron star" inside a sentence; "O star" keeps its letter. */
const lower = (name: string) =>
    name[1] === " " ? name : name[0]!.toLowerCase() + name.slice(1)
const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const withArticle = (s: string) =>
    `${/^[aeio]/i.test(s) || /^[FM] /.test(s) ? "an" : "a"} ${s}`
/** "3,210,000" */
const whole = (n: number) => Math.round(n).toLocaleString("en-US")
/** Only the first two digits of a guess mean something. */
const roughly = (n: number) => {
    const size = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1)
    return whole(Math.round(n / size) * size)
}
const percent = (n: number) =>
    `${n && n < 1 ? n.toFixed(2) : n < 10 ? n.toFixed(1) : Math.floor(n)}%`
function timeText(seconds: number): string {
    if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`
    const minutes = Math.round(seconds / 60)
    if (minutes < 60) return `${minutes} min`
    const hours = Math.round(minutes / 60)
    if (minutes < 600)
        return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
    return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`
}
/** "10.8 GB" */
const bytesText = (n: number) => `${(n / 1e9).toFixed(1)} GB`
/** "1 planet", "3 planets" */
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

const resourceText = (key: ResourceKey) => lower(resources[key])
const resourcesText = (keys: ResourceKey[]) => listAnd(keys.map(resourceText))
/** "a gas giant", but "Lava" */
const kindText = (k: KindId) =>
    kindOf(k).giant ? withArticle(lower(kinds[k])) : kinds[k]

// ---------- a card in words ----------

/** "O star or neutron star" */
const starList = (some: StarKind[]) =>
    some.length
        ? listOr(some.map((s, i) => (i ? lower(stars[s].name) : stars[s].name)))
        : "Any system"
const systemTitle = (s: SystemFacts) =>
    s.start ? "Starting system" : starList(s.stars)
const countedTitle = (s: SystemFacts) =>
    `${s.count > 1 ? `${s.count}× ` : ""}${systemTitle(s)}`

/** `veins` = amounts are numbers of veins: resources are infinite. */
const wishText = (wanted: Wish[], veins: boolean) =>
    listAnd(
        wanted.map(([key, n]) => {
            const { unit } = resourceInfo(key)
            const name = resourceText(key)
            if (!n) return name
            if (veins && unit === "ore")
                return `${plural(n, "vein")} of ${name}`
            const amount = writeAmount(n, unit, amounts)
            return unit === "/s" ? `${amount} of ${name}` : `${amount} ${name}`
        }),
    )
function moonsText(p: PlanetFacts): string {
    const texts = eachOnce(p.moons.map(planetText))
    const n = p.plainMoons
    if (n && texts.length)
        texts.push(n > 1 ? `${n} other planets` : "another planet")
    else if (n) texts.push(n > 1 ? `${n} planets` : "a planet")
    return texts.length ? ` orbited by ${listAnd(texts)}` : ""
}
function planetText(p: PlanetFacts): string {
    const noun = !p.kinds.length
        ? "planet"
        : p.anyGiant
          ? "giant planet"
          : p.giant
            ? listOr(p.kinds.map((k) => lower(kinds[k])))
            : `${listOr(p.kinds.map((k) => (kindOf(k).giant ? lower(kinds[k]) : kinds[k])))} planet`
    const on = wishText(p.wanted, p.veins)
    return `${withArticle(`${p.tidal ? "tidally locked " : ""}${noun}`)}${on ? ` with ${on}` : ""}${moonsText(p)}`
}
/** "within 8 ly of the start"; there is always some limit. */
const rangeText = (min: number, max: number | null, from: string) =>
    max === null
        ? `more than ${min} ly from ${from}`
        : min
          ? `${min} to ${max} ly from ${from}`
          : `within ${max} ly of ${from}`
const linkText = (l: LinkFacts) =>
    rangeText(
        l.minDist,
        l.maxDist,
        l.to === null ? "each other" : `${l.many ? "each " : ""}“${l.to}”`,
    )
function cardText(c: CardFacts): string {
    const parts: string[] = []
    if (c.start) parts.push("The starting system")
    else {
        const many = c.count > 1
        const name = lower(starList(c.stars))
        const what = c.stars.length
            ? many
                ? name
                : withArticle(name)
            : many
              ? "systems"
              : "a system"
        const from =
            c.maxDist === null && !c.minDist
                ? "at any distance from the start"
                : rangeText(c.minDist, c.maxDist, "the start")
        parts.push(
            `${upper(many ? `${c.count} different systems: ${what}` : what)} ${from}`,
        )
    }
    parts.push(...c.links.map(linkText))
    if (c.planets)
        parts.push(
            `${c.exactPlanets ? "exactly" : "at least"} ${plural(c.planets, "planet")}`,
        )
    if (c.wanted.length)
        parts.push(`${wishText(c.wanted, c.veins)} somewhere in it`)
    parts.push(...eachOnce(c.described.map(planetText)))
    const m = c.more
    if (m.luminosity) parts.push(`luminosity of at least ${m.luminosity}`)
    if (m.dyson) parts.push(`room for a Dyson sphere of ${m.dyson} AU`)
    if (m.inDyson)
        parts.push(`${plural(m.inDyson, "planet")} inside the Dyson sphere`)
    if (m.tidal) parts.push(plural(m.tidal, "tidally locked planet"))
    if (m.hives !== null)
        parts.push(
            m.hives
                ? `at most ${plural(m.hives, "Dark Fog hive")}`
                : "no Dark Fog hives",
        )
    return `${parts.join("; ")}.`
}

// ---------- why something is impossible ----------

const nameStars = (at: StarGroup[]) =>
    listOr(
        at.map((s) =>
            s === "main"
                ? "a main-sequence star"
                : s === "giant"
                  ? "a giant star"
                  : withArticle(lower(stars[s].name)),
        ),
    )
/** Subject of a sentence: "A black hole", "A system", "The starting system" */
const systemName = (at: Where) =>
    at === "start"
        ? "The starting system"
        : at === "all"
          ? "A system"
          : upper(nameStars(at))
/** " around a black hole"; empty when it holds for every star. */
const where = (at: Where) =>
    at === "start"
        ? " in the starting system"
        : at === "all"
          ? ""
          : ` around ${nameStars(at)}`
/** "Lava or Sulfuria", "a planet with sulfuric acid" */
const planetRef = (p: PlanetRef) =>
    p.kinds.length
        ? listOr(p.kinds.map(kindText))
        : p.wanted.length
          ? `a planet with ${resourcesText(p.wanted)}`
          : "a planet"
const carriersText = (c: Carriers) =>
    !c.allBut
        ? listOr(c.kinds.map(kindText))
        : c.kinds.length
          ? `a rocky planet other than ${listOr(c.kinds.map((k) => kinds[k]))}`
          : "a rocky planet"
/** `only` = resources that made it a giant; "giant" alone could also mean a
 *  giant star. */
const giantsNever = (what: string, only: ResourceKey[] | null) =>
    only
        ? `Only a giant planet has ${resourcesText(only)}, and giant planets ${what}.`
        : `Giant planets ${what}.`
const BECAUSE =
    "because every giant planet has a moon and every moon has its giant"

const pair = (name: string | null) =>
    name === null ? "Systems of this card" : `This system and “${name}”`

const limits = {
    // One planet
    onlyAtStart: (p: PlanetRef) =>
        `${upper(planetRef(p))} occurs only in the starting system.`,
    /** `others` = the few rocky types that do occur there. */
    typeNever: (p: PlanetRef, at: Where, others: KindId[] | null) =>
        `${upper(planetRef(p))} never occurs${where(at)}.${
            others
                ? ` The only rocky types there are ${listAnd(others.map((k) => kinds[k]))}.`
                : ""
        }`,
    onlyMagnetStars:
        "Unipolar magnet exists only around a neutron star or a black hole.",
    /** `needs` = types that can have it elsewhere. */
    resourceNever: (key: ResourceKey, at: Where, needs: Carriers | null) =>
        `${resources[key]} never occurs${where(at)}.${
            needs
                ? ` It needs ${carriersText(needs)}, and ${needs.allBut || needs.kinds.length > 1 ? "none of these occurs" : "that never occurs"} there.`
                : ""
        }`,
    typeLacks: (p: PlanetRef, key: ResourceKey, at: Where, needs: Carriers) =>
        `${upper(planetRef(p))} never has ${resourceText(key)}${where(at)}. It needs ${carriersText(needs)}.`,
    typeLacksMix: (p: PlanetRef) =>
        `${upper(planetRef(p))} never has ${resourcesText(p.wanted)} together.`,
    noPlanetHasMix: (keys: ResourceKey[], at: Where) =>
        `No planet${where(at)} has ${resourcesText(keys)} together.`,
    onlyGiantsHaveMoons:
        "Only giant planets have moons, and this one has some on this card.",
    moonNeverLocked:
        "A planet that orbits a giant planet is never tidally locked.",
    noGiantToOrbit: (at: Where) =>
        `${systemName(at)} never has a giant planet to orbit.`,
    giantNeverMoon: (only: ResourceKey[] | null) =>
        giantsNever("orbit the star, never another giant", only),
    giantNeverLocked: (only: ResourceKey[] | null) =>
        giantsNever("are never tidally locked", only),
    neverMoon: (p: PlanetRef, at: Where) =>
        `${upper(planetRef(p))} never orbits a giant planet${where(at)}.`,
    neverLocked: (p: PlanetRef, at: Where) =>
        `${upper(planetRef(p))} is never tidally locked${where(at)}.`,

    // The whole system
    giants: (at: Where, most: number) =>
        most
            ? `${systemName(at)} has at most ${plural(most, "giant planet")}.`
            : `${systemName(at)} never has a giant planet.`,
    moons: (at: Where, most: number) =>
        `A giant planet${where(at)} has at most ${plural(most, "moon")}.`,
    climate: (hot: PlanetRef, icy: PlanetRef) =>
        `${upper(planetRef(hot))} and ${planetRef(icy)} never orbit the same giant planet. All its moons are equally far from the star, but one of these needs heat and the other one cold.`,
    /** `needed` = planets that the card needs without saying so. */
    planets: (at: Where, most: number, needed: number | null) => {
        const usual =
            at === "start"
                ? "The starting system always has 4 planets."
                : most === 1
                  ? `${systemName(at)} has a single planet.`
                  : `${systemName(at)} has at most ${most} planets.`
        return needed === null
            ? usual
            : `${usual} This card would need ${needed}, ${BECAUSE}.`
    },
    fewestPlanets: (at: Where, least: number) =>
        `${systemName(at)} always has at least ${least} planets.`,
    needsMorePlanets: (needed: number) =>
        `The planets on this card need a system with at least ${needed}, ${BECAUSE}.`,
    firstIsRocky: (at: Where) =>
        `With 4 or more planets${where(at)}, the one closest to the star is never a giant or a moon.`,
    startPlanets:
        "The starting system always has 4 planets: Mariterra, the giant it orbits and only two more.",
    twins: (kind: KindId | null) =>
        kind
            ? `One system never has two planets of the same type, and ${kinds[kind]} is already on this card.`
            : "One system never has two planets of the same type.",
    allDescribed: (key: ResourceKey) =>
        `All planets of this system are already described and none of them can have ${resourceText(key)}.`,
    luminosity: (at: Where, most: number) =>
        `The luminosity${where(at)} never exceeds ${most}.`,
    dyson: (at: Where, most: number) =>
        `The largest Dyson sphere${where(at)} has a radius of ${most} AU.`,
    inDyson: (at: Where, most: number) =>
        most
            ? `A Dyson sphere${where(at)} never holds more than one planet.`
            : `A Dyson sphere${where(at)} never reaches any planet.`,
    locked: (at: Where, most: number) =>
        `At most ${plural(most, "planet")} can be tidally locked${where(at)}.`,

    // What the card wants
    asks: (n: number) => `This card asks for ${n}.`,
    asksExactly: (n: number) => `This card asks for exactly ${n}.`,
    asksRadius: (n: number) => `This card asks for ${n} AU.`,
    asksMoons: (n: number) => `One on this card has ${n}.`,
    asksFirst: "This card leaves no planet for that place.",
    fitsOnly: (at: StarGroup[]) =>
        `The rest of this card fits only ${nameStars(at)}.`,

    // The whole galaxy
    /** `starCount` = null for a galaxy of the usual size. */
    galaxyStars: (
        starCount: number | null,
        most: [star: StarGroup, n: number][],
        others: boolean,
    ) => {
        const names = most.map(([star, n]) => {
            const name =
                star === "giant" || star === "main"
                    ? `${star} star`
                    : lower(stars[star].name)
            return n === 1 ? `one ${name}` : `${n} ${name}s`
        })
        const single = most.every(([, n]) => n === 1)
        return `A galaxy${starCount ? ` of ${starCount} stars` : ""} has ${single ? "only" : "at most"} ${listAnd(names)}${others ? ", and other cards already ask for that" : ""}.`
    },
    /** Of this card and another one; `name` = null for systems of one card. */
    neverSoFar: (name: string | null, most: number) =>
        `${pair(name)} are never more than ${most} ly from each other, because they are close to the start.`,
    neverSoNear: (name: string | null, least: number) =>
        `${pair(name)} are always at least ${least} ly from each other: one of them is close to the start and the other one far from it.`,
    oneStart:
        "A galaxy has only one starting system, and it already has a card.",
    describes: (n: number) =>
        `This card already describes ${plural(n, "planet")}.`,
    chooseNumber: "Choose the number of planets first.",
}

// ---------- everything together ----------

export const en = {
    app: "DSP Seed Finder",
    /** Puts whole sentences one after another. */
    join: (sentences: string[]) => sentences.join(" "),

    stars,
    starGroups: {
        main: "Main sequence",
        giant: "Giants",
        remnant: "Remnants",
    },
    resources,
    resourceGroups: {
        common: "Ores",
        rare: "Rare",
        gas: "Giants",
        ocean: "Oceans",
    },
    kinds,
    kindGroups: {
        giant: "Giants",
        life: "With life or ocean",
        desert: "Desert",
        extreme: "Ice and volcanic",
    },
    amounts,

    top: {
        systems: "Systems",
        galaxy: "Galaxy",
        results: "Results",
        saved: "Saved",
        averages: "Averages",
        stars: "Stars",
        resources: "Resources",
        infinite: "Infinite",
        language: "Language",
    },

    card: {
        title: systemTitle,
        text: cardText,
        /** `max` = null means no limit. */
        distance: (min: number, max: number | null) =>
            max === null
                ? min
                    ? `over ${min} ly away`
                    : "any distance"
                : min
                  ? `${min}–${max} ly away`
                  : `within ${max} ly`,
        /** How far it is from systems of another card. */
        link: linkText,
        /** Cards that share a title. */
        numbered: (title: string, n: number) => `${title} ${n}`,
        planets: (n: number, exact: boolean) =>
            `${n}${exact ? "" : "+"} planets`,
        locked: "tidally locked",
        orMore: (n: number) => `or ${n} more`,
        impossible: "impossible",
        remove: "Remove",
        removeNamed: (name: string) => `Remove ${name}`,
    },

    left: {
        title: "The seed must contain",
        save: "Save",
        saveAs: "Save all cards as",
        clear: "Clear all",
        addSystem: "Add system",
        starting: "Starting system",
        saved: "Saved",
        /** Said on a card about the shown galaxy. */
        notHere: "not in this galaxy",
        andMore: (n: number) => `and ${n} more`,
        emptyTitle: "What should the seed contain?",
        empty: "Add a system, then pick its star, distance, resources and planets.",
        openSaved: "Open a saved galaxy",
    },

    editor: {
        option: (n: number) => (n > 1 ? `or option ${n}` : "Option 1"),
        removeOption: "Remove option",
        addOption: "Add alternative",
        addOptionTip:
            "Another way to satisfy this card: any one of them is enough",
        duplicate: "Duplicate",
        save: "Save system",
        saveAs: "Save this system as",
        startTitle: "Star and planets",
        start: "Every galaxy starts at a G star with 4 planets: Mariterra, the giant it orbits and two more. Add a planet to say what any of them must be.",
        star: "Star",
        anySelected: "Any of the selected",
        anyStar: "Any star",
        distance: "Distance from the start, light years",
        links: "Distance from other systems, light years",
        linksHint: "Click a system to say how far from it this one must be",
        noLinks:
            "There is no other system on the left yet. Once there is, you can say how far from it this one must be.",
        /** Systems of one card. */
        eachOther: "From each other",
        planets: "Planets in the system",
        planetCount: (n: number) => plural(n, "planet"),
        any: "Any",
        orMore: "or more",
        exactly: "exactly",
        resources: "Resources in the whole system",
        resourcesHint:
            "Click to require, then type the least amount if it matters",
        /** Planets on the card that bring a resource; `any` = named "Any …". */
        askedOn: (planets: { name: string; any: boolean }[]) =>
            `Already asked for on ${listAnd(planets.map((p) => (p.any ? lower(p.name) : p.name)))}`,
    },

    /** Names on the ruler of distances. */
    ruler: {
        start: "start",
        any: "any",
        /** `from` = name of another system, null = the start. */
        nearest: (from: string | null) =>
            `Nearest distance: ${from ?? "from the start"}`,
        farthest: (from: string | null) =>
            `Farthest distance: ${from ?? "from the start"}`,
        lightYears: (n: number) => `${n} light years`,
    },

    amount: {
        any: "any amount",
        hint: "At least this much, for example 800k or 1.5M",
        hintPerSecond: "At least this much per second, for example 2.5",
        hintVeins:
            "At least this many veins, for example 200. With infinite resources only their number matters.",
        label: (key: ResourceKey) => `Least amount of ${resources[key]}`,
    },

    more: {
        title: "More conditions",
        used: (n: number) => `${n} used`,
        any: "any",
        less: (label: string) => `Less: ${label}`,
        greater: (label: string) => `More: ${label}`,
        notLimited: "Not limited yet, so there is nothing to lower.",
        notBelow: (n: number) => `It cannot be less than ${n}.`,
        luminosity: "Luminosity",
        luminosityTop: "No star in the game is brighter.",
        dyson: "Dyson sphere radius",
        dysonUnit: " AU",
        dysonTop: "No Dyson sphere can be larger.",
        inDyson: "Planets inside the sphere",
        locked: "Tidally locked planets",
        planetsTop: "No system has more planets.",
        hives: "Dark Fog hives",
        hivesTop: "No system has more hives than this.",
        count: "Systems like this",
        countTop: (n: number) => `One card can ask for ${n} systems at most.`,
    },

    planet: {
        /** Name of a planet on a card. */
        name: (some: KindId[], anyGiant: boolean, moon: boolean) =>
            anyGiant
                ? "Any giant"
                : some.length
                  ? listOr(some.map((k) => kinds[k]))
                  : moon
                    ? "Any moon"
                    : "Any planet",
        /** Giants that share a name. */
        numbered: (name: string, n: number) => `${name} ${n}`,
        /** The name in the drawing, in two lines; there are two types or more. */
        lines: ([first, ...rest]: KindId[]) => [
            kinds[first!],
            rest.length > 1
                ? `or ${rest.length} others`
                : `or ${kinds[rest[0]!]}`,
        ],
        listTitle: "Planets on this card",
        listEmpty:
            "No planet described yet. Add one to say what type it must be and what must be on it.",
        add: "Add planet",
        addLabel: "Add a planet",
        addMoon: "Add moon",
        addMoonLabel: (giant: string) => `Add a moon to ${giant}`,
        describe: "Describe this planet",
        unknown: "any planet",
        matchTitle: "How a card is matched",
        match: "A card means “at least this”: the system may have more planets and resources than you ask for. Two cards are always two different systems, and two planets on a card are two different planets. Only giants have moons. A planet that is not under a giant may orbit anything.",
        moonOf: (giant: string) => `Moon of ${giant}`,
        remove: "Remove planet",
        removeMoon: "Remove moon",
        removeWithMoons: (n: number) =>
            `Remove with its ${n > 1 ? plural(n, "moon") : "moon"}`,
        orbits: "Orbits",
        anyOrbit: "Any orbit",
        anyOrbitTip: "The star or any giant",
        newGiant: "A giant",
        anotherGiant: "Another giant",
        newGiantTip: "Adds a giant to this card",
        moons: "Moons",
        type: "Type",
        anyType: "Any type",
        anyGiant: "Any giant",
        resources: "On this planet",
        rotation: "Rotation",
        locked: "Tidally locked",
        lockedNote: "One side always faces the star",
    },

    /** Size of the middle of the page. */
    zoom: {
        now: (n: number) => `${Math.round(n)}%`,
        reset: "Back to the normal size. Ctrl and the wheel change it.",
    },

    galaxy: {
        wanted: "Systems you look for",
        seed: "Seed",
        seedHint: "A number of up to 8 digits, as the game shows it",
        random: "Random",
        generating: "Generating…",
        failed: "The galaxy could not be generated.",
        retry: "Try again",
        map: "Map of the galaxy. Arrows choose a star, Enter opens its system.",
        view: "View",
        views: { system: "System", "6": "6 ly", "12": "12 ly", all: "All" },
        types: "Star type",
        lines: "Lines",
        rare: "Rare resources",
        lightYears: (n: number) => `${n} ly`,
        /** Star and distance in light years; null = the starting system. */
        about: (star: StarKind, distance: number | null) =>
            `${stars[star].name}, ${distance === null ? "the starting system" : `${distance} ly from the start`}`,
        luminosity: "Luminosity",
        distance: "From the start",
        dyson: "Dyson sphere up to",
        au: (n: number) => `${n} AU`,
        enter: "Open the system",
        leave: "Back to the galaxy",
        resources: "In the whole system",
        groups: { basic: "Basic", rare: "Rare", other: "Gases and oceans" },
        /** Instead of the amount of a resource that the system does not have. */
        none: "none",
        planets: "Planets",
        /** `numeral` is the one from the name in the game. */
        planet: (numeral: string, kind: KindId) => `${numeral} ${kinds[kind]}`,
        moonOf: (numeral: string) => `moon of ${numeral}`,
        startsHere: "you start here",
        ocean: "ocean",
        /** With infinite resources only the number of veins matters. */
        veins: (n: number) => plural(n, "vein"),
    },

    search: {
        start: "Start search",
        startNew: "Start a new search",
        /** What will be looked through; null = all seeds. */
        seeds: (r: SeedRange | null) =>
            r ? `Seeds ${r.first} to ${r.last}` : "All 100 million seeds",
        /** Does it stop by itself after every so many finds? */
        stops: (n: number) => `Stop after every ${whole(n)} found`,
        /** Two fields: "Seeds … to …". */
        range: {
            label: "Seeds",
            to: "to",
            first: "First seed",
            last: "Last seed",
            all: "Search all seeds",
            hint: "Empty = no limit. You can also write both at once, for example 200000-400000",
            bad: "Check the range of seeds",
        },
        goOn: "Continue search",
        results: "Show results",
        stop: "Stop",
        /** Under the button; `share` = percent of all seeds. */
        brief: (found: number, share: number) =>
            `${whole(found)} found, ${percent(share)} checked`,
        /** Why it cannot start. */
        blocked: {
            empty: "Add a system first, so that there is something to look for.",
            impossible:
                "One of the cards is marked as impossible: no galaxy has such a system. Change it first.",
            range: "The first seed must not be higher than the last one, and both are numbers from 0 to 99999999.",
        },

        rarity: "How rare it is",
        noRarity: "shown once there is something to look for",
        measuring: "trying random seeds…",
        /** `one` = one seed in so many; null = none of the tried ones. */
        odds: (one: number | null, tried: number) =>
            one === null
                ? `None of ${roughly(tried)} seeds tried so far`
                : one < 1.05
                  ? "Almost every seed has this"
                  : one < 10
                    ? `About ${Math.round(100 / one)}% of seeds`
                    : `About 1 in ${roughly(one)} seeds`,
        /** `rest` = some seeds have already been checked; `some` = it is not
         *  about all seeds. */
        takes: (seconds: number, rest: boolean, some: boolean) =>
            `${rest ? "The rest takes" : some ? "These seeds take" : "All 100 million take"} about ${timeText(seconds)}`,

        found: (n: number) => (n ? `${whole(n)} found` : "Nothing found yet"),
        running: "Searching.",
        /** Files with answers are just being prepared, see `fast`. */
        waiting: "Goes on as soon as more seeds are prepared.",
        paused: "Stopped.",
        finished: "Finished.",
        full: (n: number) =>
            `Stopped at ${whole(n)}. Continue for more, or make the cards stricter.`,
        most: (n: number) =>
            `Stopped at ${whole(n)}, more cannot be kept. Make the cards stricter, or search fewer seeds.`,
        /** Not all rows are there at once. */
        shown: (n: number, of: number) =>
            `These are ${whole(n)} of ${whole(of)}.`,
        showMore: "Show more",
        broken: "The search failed and stopped. Continue tries it again.",
        /** `r` = the range; null = all seeds. */
        checked: (n: number, share: number, r: SeedRange | null) =>
            `${n === 1 ? "1 seed" : `${whole(n)} seeds`} checked, ${percent(share)} of ${r ? `those from ${r.first} to ${r.last}` : "all"}.`,
        /** Above the cards that the results belong to. */
        searched: "What was searched for",
        between: (r: SeedRange | null) =>
            r ? `${r.first} – ${r.last}` : "all 100 million",
        change: "Change",
        changeTip: "Opens these cards on the Systems page",
        putBack: "The cards of the results are back.",
        outdated:
            "The cards on the Systems page or the range of seeds have changed since. This is what was found before.",
        nothingYet: "Galaxies appear here as soon as they are found.",
        nothing: "Continue the search, or ask for less.",
        /** Everything has been checked; `some` = it was only a range. */
        nothingAtAll: (some: boolean) =>
            some
                ? "None of these seeds has everything. Search other seeds, or ask for less."
                : "No seed has everything. Ask for less.",
        save: "Save results",
        saveAs: "Save these results as",
        export: "Export",
        exportFile: "File for this page (.json)",
        exportTable: "Table for a spreadsheet (.csv)",
        exporting: (share: number) => `Exporting, ${percent(share)}`,
        /** Why finds from an older version cannot be saved. */
        noCards:
            "The cards that this was found for are not known any more. Start a new search first.",
        /** What is in the exported table. */
        table: {
            seed: "Seed",
            distances: "Distances",
            /** `about` = its star and distance, or that you start there. */
            system: (name: string, about: string) => `${name} (${about})`,
        },
        copy: "Copy seeds",
        copied: "Copied",
        /** A found system. */
        star: (star: StarKind, distance: number) =>
            `${stars[star].name}, ${distance} ly`,
        /** Two found systems that must be so far from each other. */
        apart: (a: string, b: string, distance: number) =>
            `${a} to ${b}: ${distance} ly`,
        emptyTitle: "No search yet",
        empty: "Describe systems on the cards, then start the search. Found galaxies appear here.",

        howFar: "Progress",
        again: "Start over",
        speed: "Seeds per second",
        perSecond: whole,
        left: "Time left",
        time: timeText,
        power: "Processor",
        threads: "Threads",
        threadsTop: "Your processor has no more threads.",
        threadsHint: (n: number) =>
            `Your processor has ${n}. Fewer threads leave more power for other programs.`,
        howTitle: "How it searches",
        how: "It goes through the seeds one after another on your computer; nothing is sent anywhere. Amounts are the real ones, the same that the Galaxy page shows. You can stop at any time, close the page and continue later from the same place.",

        /** Leads to `fast` when it would take long. */
        faster: "How to make it much faster",

        previous: "Previous found galaxy",
        next: "Next found galaxy",
        position: (n: number, of: number) =>
            `${whole(n)} of ${whole(of)} found`,
    },

    /** Comparing the found galaxies. */
    compare: {
        title: "Sort results",
        hint: "Click what matters to you. Another click turns the order around. A pin keeps something in view without sorting by it.",
        pin: (name: string) => `Pin ${name}: show it without sorting by it`,
        unpin: (name: string) => `Unpin ${name}`,
        unpinAll: "Unpin all",
        names: {
            luminosity: "Luminosity",
            dyson: "Dyson sphere",
            distance: "Distance",
            planets: "Planets",
            giants: "Giants",
            inDyson: "In the sphere",
            locked: "Tidally locked",
            hives: "Dark Fog hives",
            total: "All resources",
            ores: "Ores",
            rare: "Rare",
            gases: "Gases",
        },
        sums: "An average system has 1×. The rarer a resource is, the more its amount counts. Ores are one half of all resources; rare ones and gases are the other half. A single resource is compared only with systems that have it.",
        shownAs:
            "How the results show resources and their groups. Groups are also sorted by what is shown.",
        /** On so many planets of a system. */
        oceans: (name: string, n: number) =>
            `${name}: ocean on ${plural(n, "planet")}`,
        withoutOil: (amount: string) => `${amount} without crude oil`,
        amounts: "Amounts",
        average: "× average",
        /** So many times more than in an average system. */
        times: (n: string) => `${n}×`,
        timesAverage: (n: string) => `${n}× as much as one average system has`,
        /** Of a resource that not every system has. */
        timesWhereItIs: (n: string) =>
            `${n}× as much as an average system that has it`,
        kinds: "Planets of a type",
        resources: "Resources",
        facts: "Stars and planets",
        luminosity: (n: number) => `${n} L`,
        seed: "Seed",
        sorted: (name: string, down: boolean) =>
            `Sorted by ${name}, ${down ? "highest" : "lowest"} first`,
        layout: "How the systems of a galaxy are placed",
        layouts: ["Systems under one another", "Systems next to each other"],
        /** Above the numbers under a seed: whose they are. */
        of: {
            all: "All systems",
            most: (name: string) => `Highest: ${name}`,
            least: (name: string) => `Lowest: ${name}`,
        },
        /** Whose numbers decide about the order. */
        scope: "Systems that decide",
        everywhere: "all systems together",
        only: {
            most: "only the system with the most",
            least: "only the system with the least",
        },
        scopeTip:
            "Amounts and numbers of planets are added up. Of luminosity and spheres the best one counts, of distances the farthest one. Or only one system of every galaxy decides: the one with the most or the least of what the results are sorted by.",
        reading: (share: number) => `Reading systems, ${percent(share)}`,
        tooMany:
            "All found systems would have to be read, and that would take too long. It works with up to 2,000 galaxies.",
    },

    /** What an average system has. */
    averages: {
        title: "Average system",
        /** `resources` = null means infinite. */
        setting: (resources: number | null) =>
            resources === null
                ? "With infinite resources, in numbers of veins. Resources at the top change it."
                : `With ${resources}× resources. Resources at the top change it.`,
        resource: "Resource",
        average: "Average",
        where: "Average where it is",
        systems: "Systems with it",
        rarity: "Rarity",
        share: (n: number) => `${n.toFixed(n < 10 || n > 99 ? 1 : 0)}%`,
        planets: (n: number) => plural(n, "planet"),
        ocean: {
            what: "An ocean never runs out, so planets with one are counted, not an amount.",
            /** `n` = on so many planets in 100 systems. */
            average: (name: string, n: number) =>
                `${name}: 100 systems have about ${n.toFixed(0)} planets with such an ocean. Systems without one count too.`,
            where: (name: string, n: number) =>
                n > 1.02
                    ? `${name}: a system that has such an ocean has it on ${n} planets on average. Mostly it is one planet, sometimes two or more.`
                    : `${name}: a system that has such an ocean has it almost always on a single planet.`,
            share: (name: string, n: number) =>
                `${name}: ${n.toFixed(0)} of 100 systems have at least one planet with such an ocean.`,
        },
        times: (n: number) =>
            `${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 1 : 0 })}×`,
        help: {
            average:
                "What one system has if all systems count, also those that have none of it. In the results, Ores, Rare, Gases and All resources are compared with it.",
            where: "Only systems that have it count. In the results, a single resource is compared with it.",
            systems: "How many systems have at least a bit of it.",
            rarity: "How many times less of it there is than of the most common one of its kind. It puts together how many systems have it and how much of it they have. Ores and rare resources are compared with copper, gases with hydrogen, oceans with water. Crude oil has nothing to be compared with.",
        },
        fromTitle: "Where the numbers come from",
        from: "All systems of 10,522 random galaxies with 64 stars. Numbers of veins for infinite resources come from 5,261 galaxies.",
    },

    /** Files with prepared answers. */
    fast: {
        title: "Fast search",
        what: "Facts about all 100 million seeds can be prepared and kept on your disk. Something rare is then found in seconds instead of minutes. This is for galaxies of 64 stars with 1× resources.",
        price: (bytes: number) =>
            `It needs ${bytesText(bytes)} of disk and takes from half an hour to a few hours, but only once. You can stop at any time and go on later.`,
        unable: "This browser does not let a page keep such files. Chrome and Edge do.",
        choose: "Choose a folder and start",
        locked: (folder: string) =>
            `The files are in the folder “${folder}”. The browser wants you to allow the page to read them again.`,
        allow: "Allow",
        gone: (folder: string) =>
            `The folder “${folder}” is not there. Is its disk connected?`,
        lookAgain: "Look again",
        partly: (folder: string) =>
            `Seeds that are prepared are searched much faster than the others. The files are in the folder “${folder}”.`,
        goOn: "Prepare the rest",
        building: (seconds: number | null) =>
            `Preparing${seconds === null ? "" : `, about ${timeText(seconds)} left`}. What is ready is already used.`,
        stop: "Stop preparing",
        complete: (bytes: number, folder: string) =>
            `All seeds are prepared: ${bytesText(bytes)} in the folder “${folder}”.`,
        share: percent,
        notNow: "Not used for your cards: it works only for galaxies of 64 stars with 1× resources.",
        trouble: {
            full: (bytes: number) =>
                `There is not enough free space on the disk. ${bytesText(bytes)} more is needed.`,
            failed: () => "The files could not be written into this folder.",
            refused: () =>
                "The browser does not allow writing into this folder.",
        },
        otherFolder: "Other folder",
        delete: "Delete",
        deleteNote: (bytes: number) =>
            `Deletes ${bytesText(bytes)} of prepared files. To have them again, they would have to be prepared again.`,
    },

    saved: {
        title: "Saved",
        import: "Import from file",
        export: "Export",
        exportAll: "Export all",
        nothing: "Nothing is saved yet.",
        galaxies: "Galaxies",
        noGalaxy:
            "No galaxy yet. Save above the cards on the Systems page keeps all of them together, with the number of stars and the resources.",
        systems: "Systems",
        noSystem:
            "No system yet. Open a card and choose Save system above its drawing.",
        searches: "Results",
        noSearch:
            "No results yet. Search, then choose Save results above what was found.",
        /** `share` = percent of the range that was checked; null = all of it. */
        searchText: (
            found: number,
            r: SeedRange | null,
            share: number | null,
        ) =>
            `${whole(found)} found, ${share === null ? "" : `${percent(share)} of `}${r ? `seeds ${r.first} to ${r.last}` : "all seeds"} checked.`,
        show: "Show",
        showTip: "Replaces your cards and what is on the Results page",
        open: "Open",
        openTip: "Replaces your cards",
        add: "Add",
        addTip: "Adds it to your cards",
        delete: "Delete",
        name: "Name",
        nameTaken: "This name is already used.",
        rename: "Click to rename",
        save: "Save",
        saveNote: "Kept in this browser, under Saved.",
        /** A single system goes without the others. */
        linksNote:
            "Its distance from other systems is not saved with it, only with the whole galaxy.",
        replace: "Replace",
        replaceNote: "Replaces what is saved under this name.",
        /** `rate` = null for infinite resources. */
        galaxyText: (
            cards: SystemFacts[],
            starCount: number,
            rate: number | null,
        ) => {
            const names = cards.map((c, i) =>
                i && c.count === 1 ? lower(systemTitle(c)) : countedTitle(c),
            )
            return `${upper(listAnd(names))}; ${starCount} stars, ${rate === null ? "infinite" : `${rate}×`} resources.`
        },
        /** Said after the text of the first option of a card. */
        moreOptions: (n: number) =>
            n > 1 ? `Or ${n} other options.` : "Or another option.",
        whereTitle: "Where it is kept",
        where: "Everything here stays in this browser on this computer. Clearing the browser data deletes it.",
        filesTitle: "Files",
        files: "Export makes a file that you can keep, move to another computer or send to somebody. Import adds what is in a file and never replaces what is already here.",
        /** Offered names. */
        systemName: (s: SystemFacts, distance: string) =>
            s.start ? systemTitle(s) : `${countedTitle(s)}, ${distance}`,
        galaxyName: "My galaxy",
        /** `galaxy` = name of the saved cards, or empty. */
        searchName: (galaxy: string, r: SeedRange | null) =>
            `${galaxy || "Search"}${r ? `, ${r.first} to ${r.last}` : ""}`,
        /** Names of exported files. */
        fileAll: "DSP Seed Finder - saved",
        fileSystem: (name: string) => `DSP system - ${name}`,
        fileGalaxy: (name: string) => `DSP galaxy - ${name}`,
        fileSearch: (name: string) => `DSP results - ${name}`,
    },

    /** What has just happened. */
    done: {
        undo: "Undo",
        close: "Close",
        notSaved: "This browser did not let the page save it.",
        saved: (name: string) => `Saved as “${name}”.`,
        replaced: (name: string) => `Replaced “${name}”.`,
        deleted: (name: string) => `Deleted “${name}”.`,
        renamed: (name: string) => `Renamed to “${name}”.`,
        added: (name: string) => `Added “${name}” to your cards.`,
        /** `instead` = there were other cards before. */
        opened: (name: string, instead: boolean) =>
            `Opened “${name}”${instead ? " instead of the cards that were here" : ""}.`,
        removedCards: (n: number) =>
            `Removed ${n > 1 ? `all ${n} cards` : "the card"}.`,
        /** One sentence for each thing that there is to say. */
        imported: (n: ImportFacts): string[] => {
            const out: string[] = []
            const added: string[] = []
            if (n.galaxies)
                added.push(
                    n.galaxies > 1 ? `${n.galaxies} galaxies` : "1 galaxy",
                )
            if (n.systems) added.push(plural(n.systems, "system"))
            if (n.searches)
                added.push(
                    n.searches > 1
                        ? `results of ${n.searches} searches`
                        : "results of 1 search",
                )
            if (added.length) out.push(`Added ${listAnd(added)}.`)
            if (n.known)
                out.push(
                    n.known > 1
                        ? `${n.known} were already saved.`
                        : "1 was already saved.",
                )
            if (n.unreadable) out.push(`${n.unreadable} could not be read.`)
            return out
        },
        emptyFile: "There is nothing saved in that file.",
        foreignFile: (file: string) =>
            `“${file}” is not a file from this page.`,
        newerFile: (file: string) =>
            `“${file}” comes from a newer version of this page.`,
    },

    limits,
}

/** What every language must have. */
export type Texts = typeof en
