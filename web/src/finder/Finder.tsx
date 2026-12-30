// The page: cards on the left, the open card in the middle, its planet on the
// right, the dspbp night sky behind everything.
import {
    Component,
    For,
    Show,
    createEffect,
    createMemo,
    onCleanup,
    onMount,
} from "solid-js"
import "./finder.css"
import { createNebula } from "./dspbp/nebula.js"
import {
    PLANET_GROUPS,
    ResourceKey,
    STARS,
    StarKind,
    resourceInfo,
} from "./game"
import {
    needOf,
    needOfStars,
    problems,
    whyNot,
    whyNotCard,
    whyNotStar,
} from "./limits"
import {
    Card,
    MAX_PLANETS,
    MoreConditions,
    RESOURCE_RATES,
    STAR_COUNTS,
    Slot,
    Spec,
    Wanted,
    addCard,
    addMoon,
    addSlot,
    addVariant,
    cardTitle,
    copyCard,
    currentCard,
    currentSlot,
    currentSpec,
    distText,
    editSlot,
    editSpec,
    giantsOf,
    givenBy,
    isGiant,
    moonsOf,
    nameOn,
    newGiant,
    newSlot,
    openCard,
    orbitNewGiant,
    removeCard,
    removeSlot,
    removeVariant,
    save,
    sceneOf,
    sentence,
    setCount,
    setKinds,
    setOrbit,
    setState,
    state,
    toggle,
    wantedKeys,
    whyNoCard,
    whyNoStart,
    withOrbit,
    withSlot,
} from "./model"
import {
    Btn,
    DistanceRuler,
    Head,
    Menu,
    ResourcePicker,
    Stepper,
    useWidth,
} from "./controls"
import { MessageBar, SaveBox, SavedHelp, SavedPage } from "./Saved"
import { PlanetPicture, StarPicture, SystemDrawing } from "./SystemDrawing"
import { TipLayer } from "./Tip"
import {
    addSystem,
    library,
    nameForGalaxy,
    nameForSystem,
    page,
    removeAllCards,
    saveGalaxy,
    saveSystem,
    setPage,
    whyNotAdd,
} from "./library"
import { listAnd, lower, plural } from "./words"

// ---------- what can be chosen ----------

/** A plain copy, to try changes on. Reading it follows every part of it. */
const copyOf = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const without = (w: Wanted, key: ResourceKey): Wanted =>
    Object.fromEntries(Object.entries(w).filter(([k]) => k !== key))

/** Says why a choice on the open card is impossible, or null. */
function createWhy(card: () => Card, spec: () => Spec) {
    const scene = createMemo(() => sceneOf(card()))
    const now = createMemo(() => copyOf(spec()))
    const change = (before: Partial<Spec>, after: Partial<Spec>) =>
        whyNot(scene(), { ...now(), ...before }, { ...now(), ...after })
    const slots = (id: number, s: Partial<Slot>) => ({
        slots: now().slots.map((p) => (p.id === id ? { ...p, ...s } : p)),
    })
    return {
        star: (k: StarKind) => whyNotStar(scene(), now(), k),
        resource(key: ResourceKey) {
            const rest = without(now().wanted, key)
            return change({ wanted: rest }, { wanted: { ...rest, [key]: 0 } })
        },
        planets(n: number) {
            const have = now().slots.length
            return n < have
                ? `This card already describes ${plural(have, "planet")}.`
                : change({ planets: 0, exactPlanets: false }, { planets: n })
        },
        exact: () =>
            now().planets
                ? change({ exactPlanets: false }, { exactPlanets: true })
                : "Choose the number of planets first.",
        more: (m: Partial<MoreConditions>) =>
            change({}, { more: { ...now().more, ...m } }),
        count: (n: number) =>
            whyNotCard(
                scene().others,
                { ...needOf(card()), count: n },
                scene().starCount,
            ),
        addPlanet: () =>
            whyNot(scene(), now(), withSlot(now(), newSlot({ id: 0 }))),
        addMoon: (giant: number) =>
            whyNot(
                scene(),
                now(),
                withSlot(now(), newSlot({ id: 0, around: giant })),
            ),
        orbit(id: number, giant: number | "new") {
            const before = withOrbit(now(), id, null)
            return whyNot(
                scene(),
                before,
                giant === "new"
                    ? withOrbit(withSlot(before, newGiant({ id: 0 })), id, 0)
                    : withOrbit(before, id, giant),
            )
        },
        slot: (id: number, before: Partial<Slot>, after: Partial<Slot>) =>
            change(slots(id, before), slots(id, after)),
    }
}

// ---------- background ----------

const Sky: Component = () => {
    let box!: HTMLDivElement
    onMount(() => {
        const sky = createNebula(box)
        if (!sky.ok) return
        const fit = () => {
            sky.resize(innerWidth, innerHeight)
            sky.setView(0, 0, 26, 26, false)
        }
        // It is drawn in small steps, so a slow start is no reason to give up.
        sky.mayAbort = false
        sky.setSeed(57106829)
        fit()
        addEventListener("resize", fit)
        onCleanup(() => {
            removeEventListener("resize", fit)
            sky.setOn(false)
        })
    })
    return <div class="fx-sky" ref={box} aria-hidden="true" />
}

// ---------- left: the cards ----------

const TEMPLATES: { name: string; stars: StarKind[] }[] = [
    { name: "Any system", stars: [] },
    { name: "O star", stars: ["O"] },
    { name: "Blue giant", stars: ["blueGiant"] },
    { name: "Neutron star", stars: ["neutronStar"] },
    { name: "Black hole", stars: ["blackHole"] },
    { name: "White dwarf", stars: ["whiteDwarf"] },
]

const AddSystem: Component = () => (
    <Menu
        class="add"
        button={
            <>
                <b>+</b> Add system
            </>
        }
    >
        {(close) => (
            <>
                <Btn
                    role="menuitem"
                    why={whyNoStart()}
                    onClick={() => {
                        addCard({}, true)
                        setPage("cards")
                        close()
                    }}
                >
                    <i class="home" /> Starting system
                </Btn>
                <For each={TEMPLATES}>
                    {(t) => (
                        <Btn
                            role="menuitem"
                            why={whyNoCard(needOfStars(t.stars))}
                            onClick={() => {
                                addCard({ stars: [...t.stars] })
                                setPage("cards")
                                close()
                            }}
                        >
                            <svg width="26" height="26" viewBox="-13 -13 26 26">
                                <StarPicture stars={t.stars} r={7} />
                            </svg>
                            {t.name}
                        </Btn>
                    )}
                </For>
                <Show when={library().systems.length}>
                    <h3>Saved</h3>
                    <div class="mn-saved">
                        <For each={library().systems}>
                            {(s) => (
                                <Btn
                                    role="menuitem"
                                    name={s.name}
                                    why={whyNotAdd(s)}
                                    onClick={() => {
                                        addSystem(s)
                                        setPage("cards")
                                        close()
                                    }}
                                >
                                    <svg
                                        width="26"
                                        height="26"
                                        viewBox="-13 -13 26 26"
                                    >
                                        <StarPicture
                                            stars={
                                                s.card.start
                                                    ? ["G"]
                                                    : s.card.variants[0]!.stars
                                            }
                                            r={7}
                                        />
                                    </svg>
                                    <span>{s.name}</span>
                                </Btn>
                            )}
                        </For>
                    </div>
                </Show>
            </>
        )}
    </Menu>
)

const CardItem: Component<{ card: Card }> = (props) => {
    const v = () => props.card.variants[0]!
    const keys = () => [
        ...new Set([
            ...wantedKeys(v().wanted),
            ...v().slots.flatMap((s) => wantedKeys(s.wanted)),
        ]),
    ]
    const bad = createMemo(() => {
        const scene = sceneOf(props.card, true)
        return props.card.variants.every((x) => problems(scene, x).length)
    })
    return (
        <li
            class="cd"
            classList={{
                on: page() === "cards" && state.card === props.card.id,
                bad: bad(),
            }}
        >
            <button
                type="button"
                class="cd-open"
                aria-current={
                    page() === "cards" && state.card === props.card.id
                }
                onClick={() => {
                    openCard(props.card.id)
                    setPage("cards")
                }}
            >
                <span class="cd-t">
                    <b>
                        <Show when={props.card.count > 1}>
                            <span class="num">{props.card.count}×</span>{" "}
                        </Show>
                        {cardTitle(props.card)}
                    </b>
                    <Show when={!props.card.start}>
                        <span>{distText(v())}</span>
                    </Show>
                </span>
                <SystemDrawing
                    card={props.card}
                    spec={v()}
                    width={236}
                    height={56}
                />
                <span class="cd-b">
                    <For each={keys().slice(0, 7)}>
                        {(k) => (
                            <img
                                src={resourceInfo(k).icon}
                                alt={resourceInfo(k).name}
                                title={resourceInfo(k).name}
                            />
                        )}
                    </For>
                    <Show when={keys().length > 7}>
                        <span>+{keys().length - 7}</span>
                    </Show>
                    <Show when={v().planets}>
                        <span>
                            {v().planets}
                            {v().exactPlanets ? "" : "+"} planets
                        </span>
                    </Show>
                    <Show when={v().slots.some((s) => s.tidal)}>
                        <span>tidally locked</span>
                    </Show>
                    <Show when={props.card.variants.length > 1}>
                        <span class="or">
                            or {props.card.variants.length - 1} more
                        </span>
                    </Show>
                    <Show when={bad()}>
                        <span class="warn">impossible</span>
                    </Show>
                </span>
            </button>
            <button
                type="button"
                class="fx-x"
                aria-label={`Remove ${cardTitle(props.card)}`}
                title="Remove"
                onClick={() => removeCard(props.card.id)}
            />
        </li>
    )
}

const Left: Component = () => (
    <aside class="fx-left">
        <div class="fx-scroll">
            <Head title="The seed must contain">
                <Show when={state.cards.length}>
                    <SaveBox
                        label="Save"
                        title="Save all cards as"
                        section="galaxies"
                        name={nameForGalaxy}
                        onSave={saveGalaxy}
                    />
                    <button type="button" onClick={removeAllCards}>
                        Clear all
                    </button>
                </Show>
            </Head>
            <ul class="cds">
                <For each={state.cards}>{(c) => <CardItem card={c} />}</For>
            </ul>
            <AddSystem />
        </div>
        <div class="fx-go">
            <div class="rare">
                <span>How rare it is and how long a search takes</span>
                <span>shown here once the search is connected</span>
            </div>
            <Btn
                class="hot"
                why="This is a preview of the cards. The search comes in a later step."
                onClick={() => {}}
            >
                <b>Start search</b>
                <span>Not in this preview yet</span>
            </Btn>
        </div>
    </aside>
)

// ---------- middle: the open card ----------

type Why = ReturnType<typeof createWhy>

const StarPicker: Component<{ spec: Spec; why: Why }> = (props) => {
    const groups = [
        { name: "Main sequence", group: "main" },
        { name: "Giants", group: "giant" },
        { name: "Remnants", group: "remnant" },
    ]
    return (
        <div class="sp">
            <For each={groups}>
                {(g) => (
                    <div class="sp-g">
                        <h3>{g.name}</h3>
                        <div>
                            <For
                                each={STARS.filter((s) => s.group === g.group)}
                            >
                                {(s) => (
                                    <Btn
                                        class="sp-s"
                                        classList={{
                                            on: props.spec.stars.includes(
                                                s.kind,
                                            ),
                                        }}
                                        on={props.spec.stars.includes(s.kind)}
                                        name={s.name}
                                        aria-label={s.name}
                                        why={props.why.star(s.kind)}
                                        onClick={() =>
                                            editSpec((v) => {
                                                v.stars = toggle(
                                                    v.stars,
                                                    s.kind,
                                                )
                                            })
                                        }
                                    >
                                        <svg
                                            width="52"
                                            height="48"
                                            viewBox="-26 -24 52 48"
                                        >
                                            <StarPicture
                                                stars={[s.kind]}
                                                r={9}
                                            />
                                        </svg>
                                        <span>{s.short}</span>
                                    </Btn>
                                )}
                            </For>
                        </div>
                    </div>
                )}
            </For>
        </div>
    )
}

const PlanetCount: Component<{ spec: Spec; why: Why }> = (props) => {
    const set = (n: number) =>
        editSpec((v) => {
            v.planets = n && Math.max(n, v.slots.length)
            if (!n) v.exactPlanets = false
        })
    return (
        <div class="pc">
            <div class="pc-n">
                <button
                    type="button"
                    classList={{ on: !props.spec.planets }}
                    onClick={() => set(0)}
                >
                    Any
                </button>
                <For each={[1, 2, 3, 4, 5, 6]}>
                    {(n) => (
                        <Btn
                            class="num"
                            classList={{ on: props.spec.planets === n }}
                            on={props.spec.planets === n}
                            name={plural(n, "planet")}
                            why={props.why.planets(n)}
                            onClick={() => set(n)}
                        >
                            {n}
                        </Btn>
                    )}
                </For>
            </div>
            <div class="pc-m">
                <Btn
                    classList={{
                        on: !!props.spec.planets && !props.spec.exactPlanets,
                    }}
                    why={
                        props.spec.planets
                            ? null
                            : "Choose the number of planets first."
                    }
                    onClick={() => editSpec((v) => (v.exactPlanets = false))}
                >
                    or more
                </Btn>
                <Btn
                    classList={{ on: props.spec.exactPlanets }}
                    on={props.spec.exactPlanets}
                    why={props.why.exact()}
                    onClick={() => editSpec((v) => (v.exactPlanets = true))}
                >
                    exactly
                </Btn>
            </div>
        </div>
    )
}

const More: Component<{ card: Card; spec: Spec; why: Why }> = (props) => {
    const m = () => props.spec.more
    const used = () =>
        [
            m().luminosity,
            m().dyson,
            m().inDyson,
            m().tidal,
            m().hives !== null,
            props.card.count > 1,
        ].filter(Boolean).length
    return (
        <details class="more" open={used() > 0}>
            <summary>
                More conditions
                <Show when={used()}>
                    <span>{used()} used</span>
                </Show>
            </summary>
            <div class="more-g">
                <Stepper
                    label="Luminosity"
                    value={m().luminosity}
                    min={0}
                    max={2.7}
                    step={0.1}
                    prefix="≥ "
                    none="any"
                    why={(n) => props.why.more({ luminosity: n })}
                    top="No star in the game is brighter."
                    onChange={(n) => editSpec((v) => (v.more.luminosity = n))}
                />
                <Stepper
                    label="Dyson sphere radius"
                    value={m().dyson}
                    min={0}
                    max={6}
                    step={0.25}
                    prefix="≥ "
                    unit=" AU"
                    none="any"
                    why={(n) => props.why.more({ dyson: n })}
                    top="No Dyson sphere can be larger."
                    onChange={(n) => editSpec((v) => (v.more.dyson = n))}
                />
                <Stepper
                    label="Planets inside the sphere"
                    value={m().inDyson}
                    min={0}
                    max={MAX_PLANETS}
                    prefix="≥ "
                    none="any"
                    why={(n) => props.why.more({ inDyson: n })}
                    top="No system has more planets."
                    onChange={(n) => editSpec((v) => (v.more.inDyson = n))}
                />
                <Stepper
                    label="Tidally locked planets"
                    value={m().tidal}
                    min={0}
                    max={MAX_PLANETS}
                    prefix="≥ "
                    none="any"
                    why={(n) => props.why.more({ tidal: n })}
                    top="No system has more planets."
                    onChange={(n) => editSpec((v) => (v.more.tidal = n))}
                />
                <Stepper
                    label="Dark Fog hives"
                    value={m().hives ?? -1}
                    min={-1}
                    max={8}
                    prefix="≤ "
                    none="any"
                    top="No system has more hives than this."
                    onChange={(n) =>
                        editSpec((v) => (v.more.hives = n < 0 ? null : n))
                    }
                />
                <Show when={!props.card.start}>
                    <Stepper
                        label="Systems like this"
                        value={props.card.count}
                        min={1}
                        max={10}
                        prefix="≥ "
                        why={props.why.count}
                        top="One card can ask for 10 systems at most."
                        onChange={setCount}
                    />
                </Show>
            </div>
        </details>
    )
}

const Editor: Component<{ card: Card; spec: Spec }> = (props) => {
    let stage!: HTMLDivElement
    const width = useWidth(() => stage)
    const why = createWhy(
        () => props.card,
        () => props.spec,
    )
    const wrong = createMemo(() =>
        problems(sceneOf(props.card, true), props.spec),
    )
    /** Resources the system must have because its planets must. */
    const given = (key: ResourceKey) => {
        const g = givenBy(props.spec, key)
        return (
            g && {
                ...g,
                from: `Already asked for on ${listAnd([...new Set(g.planets.map((s) => nameOn(props.spec, s)))].map((n) => (/^Any /.test(n) ? lower(n) : n)))}`,
            }
        )
    }
    return (
        <div class="fx-scroll ed">
            <div class="ed-top">
                <h1>
                    {cardTitle(props.card, props.spec)}
                    <Show when={!props.card.start}>
                        <span>{distText(props.spec)}</span>
                    </Show>
                </h1>
                <div class="ed-or">
                    <Show when={props.card.variants.length > 1}>
                        <For each={props.card.variants}>
                            {(_, i) => (
                                <button
                                    type="button"
                                    classList={{ on: state.variant === i() }}
                                    onClick={() => openCard(props.card.id, i())}
                                >
                                    {i() ? `or option ${i() + 1}` : "Option 1"}
                                </button>
                            )}
                        </For>
                        <button
                            type="button"
                            onClick={() => removeVariant(state.variant)}
                        >
                            Remove option
                        </button>
                    </Show>
                    <button
                        type="button"
                        title="Another way to satisfy this card: any one of them is enough"
                        onClick={addVariant}
                    >
                        Add alternative
                    </button>
                    <Show when={!props.card.start}>
                        <Btn
                            why={whyNoCard(needOf(props.card))}
                            onClick={() => copyCard(props.card.id)}
                        >
                            Duplicate
                        </Btn>
                    </Show>
                    <SaveBox
                        label="Save system"
                        title="Save this system as"
                        section="systems"
                        name={() => nameForSystem(props.card)}
                        onSave={(name) => saveSystem(props.card, name)}
                    />
                </div>
            </div>
            <div
                class="ed-stage"
                ref={stage}
                onClick={() => setState("slot", null)}
            >
                <Show when={width()}>
                    <SystemDrawing
                        large
                        card={props.card}
                        spec={props.spec}
                        width={width()}
                        selected={state.slot}
                        onPick={(id) => setState("slot", id)}
                        onAdd={() => addSlot()}
                        whyNotAdd={why.addPlanet()}
                        onAddMoon={addMoon}
                        whyNotAddMoon={why.addMoon}
                    />
                </Show>
            </div>
            <p class="ed-say" classList={{ warn: wrong().length > 0 }}>
                {wrong().length
                    ? wrong().join(" ")
                    : sentence(props.card, props.spec)}
            </p>

            <Show
                when={!props.card.start}
                fallback={
                    <>
                        <Head title="Star and planets" />
                        <p class="fx-hint">
                            Every galaxy starts at a G star with 4 planets:
                            Mariterra, the giant it orbits and two more. Add a
                            planet to say what any of them must be.
                        </p>
                    </>
                }
            >
                <Head title="Star">
                    {props.spec.stars.length
                        ? "Any of the selected"
                        : "Any star"}
                </Head>
                <StarPicker spec={props.spec} why={why} />
                <Head title="Distance from the start, light years">
                    {distText(props.spec)}
                </Head>
                <DistanceRuler
                    min={props.spec.minDist}
                    max={props.spec.maxDist}
                    onChange={(min, max) =>
                        editSpec((v) => {
                            v.minDist = min
                            v.maxDist = max
                        })
                    }
                />
                <div class="ed-row">
                    <h2>Planets in the system</h2>
                    <PlanetCount spec={props.spec} why={why} />
                </div>
            </Show>

            <Head title="Resources in the whole system">
                Click to require, then type the least amount if it matters
            </Head>
            <ResourcePicker
                wanted={props.spec.wanted}
                why={why.resource}
                given={given}
                edit={(fn) => editSpec((v) => fn(v.wanted))}
            />

            <More card={props.card} spec={props.spec} why={why} />
        </div>
    )
}

// ---------- right: one planet ----------

const PlanetRow: Component<{ slot: Slot }> = (props) => (
    <button type="button" onClick={() => setState("slot", props.slot.id)}>
        <svg width="40" height="40" viewBox="-20 -20 40 40">
            <PlanetPicture
                kinds={props.slot.kinds}
                r={props.slot.around === null ? 13 : 10}
            />
        </svg>
        <span>
            {nameOn(currentSpec()!, props.slot)}
            <Show when={props.slot.tidal}>
                <small>tidally locked</small>
            </Show>
        </span>
        <span class="pls-i">
            <For each={wantedKeys(props.slot.wanted).slice(0, 4)}>
                {(k) => (
                    <img
                        src={resourceInfo(k).icon}
                        alt={resourceInfo(k).name}
                    />
                )}
            </For>
        </span>
    </button>
)

/** The moons of a giant with a button for one more. */
const MoonList: Component<{ giant: Slot; why: Why }> = (props) => (
    <ul class="pls-m">
        <For each={moonsOf(currentSpec()!, props.giant.id)}>
            {(m) => (
                <li>
                    <PlanetRow slot={m} />
                </li>
            )}
        </For>
        <li>
            <Btn
                class="pls-add"
                name="Add moon"
                why={props.why.addMoon(props.giant.id)}
                onClick={() => addMoon(props.giant.id)}
            >
                <b>+</b> Add moon
            </Btn>
        </li>
    </ul>
)

/** Which giant the open planet orbits. */
const OrbitPicker: Component<{ slot: Slot; why: Why }> = (props) => {
    const giants = () => giantsOf(currentSpec()!)
    const whyNew = () => props.why.orbit(props.slot.id, "new")
    const newName = () => (giants().length ? "Another giant" : "A giant")
    return (
        <div class="ob">
            <Btn
                on={props.slot.around === null}
                classList={{ on: props.slot.around === null }}
                tip="The star or any giant"
                onClick={() => setOrbit(null)}
            >
                Any orbit
            </Btn>
            <For each={giants()}>
                {(g) => (
                    <Btn
                        on={props.slot.around === g.id}
                        classList={{ on: props.slot.around === g.id }}
                        name={`Moon of ${nameOn(currentSpec()!, g)}`}
                        why={props.why.orbit(props.slot.id, g.id)}
                        onClick={() => setOrbit(g.id)}
                    >
                        <svg width="26" height="26" viewBox="-13 -13 26 26">
                            <PlanetPicture kinds={g.kinds} r={9} />
                        </svg>
                        {nameOn(currentSpec()!, g)}
                    </Btn>
                )}
            </For>
            <Btn
                class="new"
                name={newName()}
                tip="Adds a giant to this card"
                why={whyNew()}
                onClick={orbitNewGiant}
            >
                <b>+</b> {newName()}
            </Btn>
        </div>
    )
}

const PlanetPanel: Component = () => {
    const slot = () => currentSlot()!
    const why = createWhy(
        () => currentCard()!,
        () => currentSpec()!,
    )
    const moons = () => moonsOf(currentSpec()!, slot().id)
    const host = () => currentSpec()!.slots.find((g) => g.id === slot().around)
    const whyResource = (key: ResourceKey) => {
        const rest = without(slot().wanted, key)
        return why.slot(
            slot().id,
            { wanted: rest },
            { wanted: { ...rest, [key]: 0 } },
        )
    }
    return (
        <>
            <div class="pl-top">
                <svg width="84" height="84" viewBox="-42 -42 84 84">
                    <PlanetPicture kinds={slot().kinds} r={26} />
                </svg>
                <div>
                    <b>{nameOn(currentSpec()!, slot())}</b>
                    <Show when={host()}>
                        {(g) => (
                            <span>
                                Moon of{" "}
                                <button
                                    type="button"
                                    onClick={() => setState("slot", g().id)}
                                >
                                    {nameOn(currentSpec()!, g())}
                                </button>
                            </span>
                        )}
                    </Show>
                    <button type="button" onClick={() => removeSlot(slot().id)}>
                        {moons().length
                            ? `Remove with its ${moons().length > 1 ? plural(moons().length, "moon") : "moon"}`
                            : host()
                              ? "Remove moon"
                              : "Remove planet"}
                    </button>
                </div>
            </div>
            <Show
                when={isGiant(slot())}
                fallback={
                    <>
                        <Head title="Orbits" />
                        <OrbitPicker slot={slot()} why={why} />
                    </>
                }
            >
                <Head title="Moons" />
                <MoonList giant={slot()} why={why} />
            </Show>
            <Head title="Type">
                <Show when={slot().kinds.length} fallback="Any type">
                    <button type="button" onClick={() => setKinds(() => [])}>
                        {moons().length ? "Any giant" : "Any type"}
                    </button>
                </Show>
            </Head>
            <div class="pk">
                <For each={PLANET_GROUPS}>
                    {(g) => (
                        <>
                            <h3>{g.name}</h3>
                            <div class="pk-g">
                                <For each={g.kinds}>
                                    {(k) => (
                                        <Btn
                                            classList={{
                                                on: slot().kinds.includes(
                                                    k.name,
                                                ),
                                            }}
                                            on={slot().kinds.includes(k.name)}
                                            name={k.name}
                                            why={why.slot(
                                                slot().id,
                                                { kinds: [] },
                                                { kinds: [k.name] },
                                            )}
                                            onClick={() =>
                                                setKinds((kinds) =>
                                                    toggle(kinds, k.name),
                                                )
                                            }
                                        >
                                            <svg
                                                width="44"
                                                height="44"
                                                viewBox="-22 -22 44 44"
                                            >
                                                <PlanetPicture
                                                    kinds={[k.name]}
                                                    r={k.giant ? 18 : 15}
                                                />
                                            </svg>
                                            <span>{k.name}</span>
                                        </Btn>
                                    )}
                                </For>
                            </div>
                        </>
                    )}
                </For>
            </div>
            <Head title="On this planet" />
            <ResourcePicker
                compact
                wanted={slot().wanted}
                why={whyResource}
                edit={(fn) => editSlot((s) => fn(s.wanted))}
            />
            <Head title="Rotation" />
            <div class="tg">
                <Btn
                    role="switch"
                    aria-checked={slot().tidal}
                    classList={{ on: slot().tidal }}
                    on={slot().tidal}
                    name="Tidally locked"
                    why={why.slot(slot().id, { tidal: false }, { tidal: true })}
                    onClick={() => editSlot((s) => (s.tidal = !s.tidal))}
                >
                    <i />
                    <span>
                        Tidally locked
                        <small>One side always faces the star</small>
                    </span>
                </Btn>
            </div>
        </>
    )
}

const PlanetList: Component = () => {
    const why = createWhy(
        () => currentCard()!,
        () => currentSpec()!,
    )
    return (
        <>
            <Head title="Planets on this card" />
            <Show
                when={currentSpec()?.slots.length}
                fallback={
                    <p class="fx-hint">
                        No planet described yet. Add one to say what type it
                        must be and what must be on it.
                    </p>
                }
            >
                <ul class="pls">
                    <For
                        each={currentSpec()!.slots.filter(
                            (s) => s.around === null,
                        )}
                    >
                        {(s) => (
                            <li>
                                <PlanetRow slot={s} />
                                <Show when={isGiant(s)}>
                                    <MoonList giant={s} why={why} />
                                </Show>
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
            <Btn class="fx-add" why={why.addPlanet()} onClick={() => addSlot()}>
                <b>+</b> Add planet
            </Btn>
            <Head title="How a card is matched" />
            <p class="fx-hint">
                A card means “at least this”: the system may have more planets
                and resources than you ask for. Two cards are always two
                different systems, and two planets on a card are two different
                planets. Only giants have moons. A planet that is not under a
                giant may orbit anything.
            </p>
        </>
    )
}

export const Finder: Component = () => {
    createEffect(() => {
        // Touch everything, so that any change is saved.
        JSON.stringify(state)
        save()
    })
    return (
        <>
            <Sky />
            <header class="fx-top">
                <svg
                    class="logo"
                    width="22"
                    height="22"
                    viewBox="-11 -11 22 22"
                    aria-hidden="true"
                >
                    <circle r="3.6" fill="#ffd76a" />
                    <ellipse rx="10" ry="4" transform="rotate(-24)" />
                    <circle cx="8" cy="-5.6" r="1.7" fill="#a8c8ff" />
                </svg>
                <b>DSP Seed Finder</b>
                <nav>
                    <button
                        type="button"
                        classList={{ on: page() === "cards" }}
                        aria-current={page() === "cards" ? "page" : undefined}
                        onClick={() => setPage("cards")}
                    >
                        Systems
                    </button>
                    <span
                        tabindex="0"
                        data-why="The galaxy view comes in a later step."
                    >
                        Galaxy
                    </span>
                    <button
                        type="button"
                        classList={{ on: page() === "saved" }}
                        aria-current={page() === "saved" ? "page" : undefined}
                        onClick={() => setPage("saved")}
                    >
                        Saved
                    </button>
                </nav>
                <label>
                    Stars
                    <select
                        value={state.starCount}
                        onChange={(e) =>
                            setState("starCount", +e.currentTarget.value)
                        }
                    >
                        <For each={STAR_COUNTS}>
                            {(n) => <option value={n}>{n}</option>}
                        </For>
                    </select>
                </label>
                <label>
                    Resources
                    <select
                        value={state.resources}
                        onChange={(e) =>
                            setState("resources", +e.currentTarget.value)
                        }
                    >
                        <For each={RESOURCE_RATES}>
                            {(n) => (
                                <option value={n}>
                                    {n === 100 ? "Infinite" : `${n}×`}
                                </option>
                            )}
                        </For>
                    </select>
                </label>
            </header>
            <main class="fx-shell">
                <Left />
                <section class="fx-mid">
                    <Show when={page() === "saved"}>
                        <SavedPage />
                    </Show>
                    <Show when={page() === "cards"}>
                        <Show
                            when={currentCard()}
                            keyed
                            fallback={
                                <div class="fx-empty">
                                    <h1>What should the seed contain?</h1>
                                    <p>
                                        Add a system, then pick its star,
                                        distance, resources and planets.
                                    </p>
                                    <AddSystem />
                                    <Show when={library().galaxies.length}>
                                        <button
                                            type="button"
                                            class="fx-link"
                                            onClick={() => setPage("saved")}
                                        >
                                            Open a saved galaxy
                                        </button>
                                    </Show>
                                </div>
                            }
                        >
                            {(c) => (
                                <Show when={c.variants[state.variant]}>
                                    {(v) => <Editor card={c} spec={v()} />}
                                </Show>
                            )}
                        </Show>
                    </Show>
                </section>
                <aside class="fx-right">
                    <div class="fx-scroll">
                        <Show when={page() === "saved"}>
                            <SavedHelp />
                        </Show>
                        <Show when={page() === "cards" && currentCard()}>
                            <Show
                                when={currentSlot()}
                                fallback={<PlanetList />}
                            >
                                <PlanetPanel />
                            </Show>
                        </Show>
                    </div>
                </aside>
            </main>
            <MessageBar />
            <TipLayer />
        </>
    )
}

export default Finder
