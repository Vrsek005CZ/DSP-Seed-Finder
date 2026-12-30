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
    STARS,
    StarKind,
    possibleKinds,
    resourceInfo,
} from "./game"
import {
    Card,
    MAX_PLANETS,
    Spec,
    addCard,
    addSlot,
    addVariant,
    allowedResources,
    cardTitle,
    clearCards,
    copyCard,
    currentCard,
    currentSlot,
    currentSpec,
    distText,
    editSlot,
    editSpec,
    isGiant,
    openCard,
    problems,
    removeCard,
    removeSlot,
    removeVariant,
    save,
    sentence,
    setCount,
    setState,
    slotName,
    state,
    toggle,
    wantedKeys,
} from "./model"
import {
    DistanceRuler,
    Head,
    Menu,
    ResourcePicker,
    Stepper,
    useWidth,
} from "./controls"
import { PlanetPicture, StarPicture, SystemDrawing } from "./SystemDrawing"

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
                <Show when={!state.cards.some((c) => c.start)}>
                    <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                            addCard({}, true)
                            close()
                        }}
                    >
                        <i class="home" /> Starting system
                    </button>
                </Show>
                <For each={TEMPLATES}>
                    {(t) => (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                addCard({ stars: [...t.stars] })
                                close()
                            }}
                        >
                            <svg width="26" height="26" viewBox="-13 -13 26 26">
                                <StarPicture stars={t.stars} r={7} />
                            </svg>
                            {t.name}
                        </button>
                    )}
                </For>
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
    const bad = () =>
        props.card.variants.every((x) => problems(props.card, x).length)
    return (
        <li
            class="cd"
            classList={{ on: state.card === props.card.id, bad: bad() }}
        >
            <button
                type="button"
                class="cd-open"
                aria-current={state.card === props.card.id}
                onClick={() => openCard(props.card.id)}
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
                    <button type="button" onClick={clearCards}>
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
            <button type="button" class="hot" disabled>
                <b>Start search</b>
                <span>Not in this preview yet</span>
            </button>
        </div>
    </aside>
)

// ---------- middle: the open card ----------

const StarPicker: Component<{ card: Card; spec: Spec }> = (props) => {
    const groups = [
        { name: "Main sequence", group: "main" },
        { name: "Giants", group: "giant" },
        { name: "Remnants", group: "remnant" },
    ]
    return (
        <div class="sp">
            <For
                each={
                    props.card.start
                        ? groups.filter((g) => g.group === "main")
                        : groups
                }
            >
                {(g) => (
                    <div class="sp-g">
                        <h3>{g.name}</h3>
                        <div>
                            <For
                                each={STARS.filter((s) => s.group === g.group)}
                            >
                                {(s) => (
                                    <button
                                        type="button"
                                        class="sp-s"
                                        classList={{
                                            on: props.spec.stars.includes(
                                                s.kind,
                                            ),
                                        }}
                                        aria-pressed={props.spec.stars.includes(
                                            s.kind,
                                        )}
                                        title={s.name}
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
                                    </button>
                                )}
                            </For>
                        </div>
                    </div>
                )}
            </For>
        </div>
    )
}

const PlanetCount: Component<{ spec: Spec }> = (props) => {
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
                        <button
                            type="button"
                            class="num"
                            classList={{ on: props.spec.planets === n }}
                            disabled={n < props.spec.slots.length}
                            onClick={() => set(n)}
                        >
                            {n}
                        </button>
                    )}
                </For>
            </div>
            <div class="pc-m">
                <button
                    type="button"
                    classList={{
                        on: !!props.spec.planets && !props.spec.exactPlanets,
                    }}
                    disabled={!props.spec.planets}
                    onClick={() => editSpec((v) => (v.exactPlanets = false))}
                >
                    or more
                </button>
                <button
                    type="button"
                    classList={{
                        on: !!props.spec.planets && props.spec.exactPlanets,
                    }}
                    disabled={!props.spec.planets}
                    onClick={() => editSpec((v) => (v.exactPlanets = true))}
                >
                    exactly
                </button>
            </div>
        </div>
    )
}

const More: Component<{ card: Card; spec: Spec }> = (props) => {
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
                    max={2.6}
                    step={0.1}
                    prefix="≥ "
                    none="any"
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
                    onChange={(n) => editSpec((v) => (v.more.dyson = n))}
                />
                <Stepper
                    label="Planets inside the sphere"
                    value={m().inDyson}
                    min={0}
                    max={MAX_PLANETS}
                    prefix="≥ "
                    none="any"
                    onChange={(n) => editSpec((v) => (v.more.inDyson = n))}
                />
                <Stepper
                    label="Tidally locked planets"
                    value={m().tidal}
                    min={0}
                    max={MAX_PLANETS}
                    prefix="≥ "
                    none="any"
                    onChange={(n) => editSpec((v) => (v.more.tidal = n))}
                />
                <Stepper
                    label="Dark Fog hives"
                    value={m().hives ?? -1}
                    min={-1}
                    max={8}
                    prefix="≤ "
                    none="any"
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
    const allowed = createMemo(() =>
        allowedResources(props.card, props.spec, null),
    )
    const wrong = createMemo(() => problems(props.card, props.spec))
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
                        <button
                            type="button"
                            onClick={() => copyCard(props.card.id)}
                        >
                            Duplicate
                        </button>
                    </Show>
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
                        height={264}
                        selected={state.slot}
                        onPick={(id) => setState("slot", id)}
                        onAdd={() => addSlot()}
                    />
                </Show>
            </div>
            <p class="ed-say" classList={{ warn: wrong().length > 0 }}>
                {wrong().length
                    ? wrong().join(" ")
                    : sentence(props.card, props.spec)}
            </p>

            <Head title="Star">
                {props.spec.stars.length ? "Any of the selected" : "Any star"}
            </Head>
            <StarPicker card={props.card} spec={props.spec} />

            <Show when={!props.card.start}>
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
            </Show>

            <div class="ed-row">
                <h2>Planets in the system</h2>
                <PlanetCount spec={props.spec} />
            </div>

            <Head title="Resources in the whole system">
                Click to require, then type the least amount if it matters
            </Head>
            <ResourcePicker
                wanted={props.spec.wanted}
                allowed={allowed()}
                why={
                    props.card.start
                        ? "never in the starting system"
                        : "never around this star"
                }
                edit={(fn) => editSpec((v) => fn(v.wanted))}
            />

            <More card={props.card} spec={props.spec} />
        </div>
    )
}

// ---------- right: one planet ----------

const PlanetPanel: Component = () => {
    const slot = () => currentSlot()!
    const kinds = createMemo(
        () => new Set(possibleKinds(currentCard()!.start).map((k) => k.name)),
    )
    const allowed = createMemo(() =>
        allowedResources(currentCard()!, currentSpec()!, slot()),
    )
    return (
        <>
            <div class="pl-top">
                <svg width="84" height="84" viewBox="-42 -42 84 84">
                    <PlanetPicture kinds={slot().kinds} r={26} />
                </svg>
                <div>
                    <b>{slotName(slot())}</b>
                    <button type="button" onClick={() => removeSlot(slot().id)}>
                        Remove planet
                    </button>
                </div>
            </div>
            <Head title="Type">
                <Show when={slot().kinds.length} fallback="Any type">
                    <button
                        type="button"
                        onClick={() => editSlot((s) => (s.kinds = []))}
                    >
                        Any type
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
                                        <button
                                            type="button"
                                            classList={{
                                                on: slot().kinds.includes(
                                                    k.name,
                                                ),
                                            }}
                                            aria-pressed={slot().kinds.includes(
                                                k.name,
                                            )}
                                            disabled={
                                                !kinds().has(k.name) &&
                                                !slot().kinds.includes(k.name)
                                            }
                                            title={
                                                kinds().has(k.name)
                                                    ? k.name
                                                    : `${k.name}: ${k.birthOnly ? "only" : "never"} in the starting system`
                                            }
                                            onClick={() =>
                                                editSlot((s) => {
                                                    s.kinds = toggle(
                                                        s.kinds,
                                                        k.name,
                                                    )
                                                    if (isGiant(s))
                                                        s.moon = false
                                                })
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
                                        </button>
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
                allowed={allowed()}
                why="never on this planet type"
                edit={(fn) => editSlot((s) => fn(s.wanted))}
            />
            <Head title="Orbit" />
            <div class="tg">
                <button
                    type="button"
                    role="switch"
                    aria-checked={slot().tidal}
                    classList={{ on: slot().tidal }}
                    onClick={() => editSlot((s) => (s.tidal = !s.tidal))}
                >
                    <i />
                    <span>
                        Tidally locked
                        <small>One side always faces the star</small>
                    </span>
                </button>
                <button
                    type="button"
                    role="switch"
                    aria-checked={slot().moon}
                    classList={{ on: slot().moon }}
                    disabled={isGiant(slot())}
                    onClick={() => editSlot((s) => (s.moon = !s.moon))}
                >
                    <i />
                    <span>
                        Orbits a giant
                        <small>A moon of a gas or ice giant</small>
                    </span>
                </button>
            </div>
        </>
    )
}

const PlanetList: Component = () => (
    <>
        <Head title="Planets on this card" />
        <Show
            when={currentSpec()?.slots.length}
            fallback={
                <p class="fx-hint">
                    No planet described yet. Add one to say what type it must be
                    and what must be on it.
                </p>
            }
        >
            <ul class="pls">
                <For each={currentSpec()!.slots}>
                    {(s) => (
                        <li>
                            <button
                                type="button"
                                onClick={() => setState("slot", s.id)}
                            >
                                <svg
                                    width="40"
                                    height="40"
                                    viewBox="-20 -20 40 40"
                                >
                                    <PlanetPicture kinds={s.kinds} r={13} />
                                </svg>
                                <span>
                                    {slotName(s)}
                                    <small>
                                        {[
                                            s.tidal && "tidally locked",
                                            s.moon && "orbits a giant",
                                        ]
                                            .filter(Boolean)
                                            .join(", ")}
                                    </small>
                                </span>
                                <span class="pls-i">
                                    <For
                                        each={wantedKeys(s.wanted).slice(0, 4)}
                                    >
                                        {(k) => (
                                            <img
                                                src={resourceInfo(k).icon}
                                                alt={resourceInfo(k).name}
                                            />
                                        )}
                                    </For>
                                </span>
                            </button>
                        </li>
                    )}
                </For>
            </ul>
        </Show>
        <Show when={(currentSpec()?.slots.length ?? 0) < MAX_PLANETS}>
            <button type="button" class="fx-add" onClick={() => addSlot()}>
                <b>+</b> Add planet
            </button>
        </Show>
        <Head title="How a card is matched" />
        <p class="fx-hint">
            A card means “at least this”: the system may have more planets and
            resources than you ask for. Two cards are always two different
            systems, and two planets on a card are two different planets.
        </p>
    </>
)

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
                    <span class="on">Systems</span>
                    <span title="Comes in the next step">Galaxy</span>
                </nav>
                <label>
                    Stars
                    <select
                        value={state.starCount}
                        onChange={(e) =>
                            setState("starCount", +e.currentTarget.value)
                        }
                    >
                        <For
                            each={Array.from({ length: 33 }, (_, i) => 64 - i)}
                        >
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
                        <For each={[0.1, 0.5, 0.8, 1, 1.5, 2, 3, 5, 8, 100]}>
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
                    <Show
                        when={currentCard()}
                        keyed
                        fallback={
                            <div class="fx-empty">
                                <h1>What should the seed contain?</h1>
                                <p>
                                    Add a system, then pick its star, distance,
                                    resources and planets.
                                </p>
                                <AddSystem />
                            </div>
                        }
                    >
                        {(c) => (
                            <Show when={c.variants[state.variant]}>
                                {(v) => <Editor card={c} spec={v()} />}
                            </Show>
                        )}
                    </Show>
                </section>
                <aside class="fx-right">
                    <div class="fx-scroll">
                        <Show when={currentCard()}>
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
        </>
    )
}

export default Finder
