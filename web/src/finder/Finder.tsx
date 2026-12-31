// The page: cards on the left, the open card in the middle, its planet on the
// right, the dspbp night sky behind everything.
import { Component, For, Show, createEffect, createMemo } from "solid-js"
import "./finder.css"
import {
    PLANET_GROUPS,
    ResourceKey,
    STARS,
    StarKind,
    resourceInfo,
} from "./game"
import { LANGUAGES, chooseLanguage, language, t } from "./lang"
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
    cardName,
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
    isAnyGiant,
    isGiant,
    linkBetween,
    linkFacts,
    linksOf,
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
    setLink,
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
    Around,
    Btn,
    DistanceRuler,
    Head,
    Menu,
    ResourcePicker,
    Stepper,
    useWidth,
} from "./controls"
import type { CardMatch } from "./core"
import { choose, galaxy, matches } from "./galaxy"
import { GalaxyPage, StarPanel } from "./GalaxyPage"
import { found, isImpossible, run } from "./search"
import { ResultsPage, SearchBox, SearchPanel } from "./Results"
import { MessageBar, SaveBox, SavedHelp, SavedPage } from "./Saved"
import { Sky } from "./Sky"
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
                ? t().limits.describes(have)
                : change({ planets: 0, exactPlanets: false }, { planets: n })
        },
        exact: () =>
            now().planets
                ? change({ exactPlanets: false }, { exactPlanets: true })
                : t().limits.chooseNumber,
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

// ---------- left: the cards ----------

/** Stars offered for a new card. */
const TEMPLATES: StarKind[][] = [
    [],
    ["O"],
    ["blueGiant"],
    ["neutronStar"],
    ["blackHole"],
    ["whiteDwarf"],
]

const AddSystem: Component = () => (
    <Menu
        class="add"
        button={
            <>
                <b>+</b> {t().left.addSystem}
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
                    <i class="home" /> {t().left.starting}
                </Btn>
                <For each={TEMPLATES}>
                    {(stars) => (
                        <Btn
                            role="menuitem"
                            why={whyNoCard(needOfStars(stars))}
                            onClick={() => {
                                addCard({ stars: [...stars] })
                                setPage("cards")
                                close()
                            }}
                        >
                            <svg width="26" height="26" viewBox="-13 -13 26 26">
                                <StarPicture stars={stars} r={7} />
                            </svg>
                            {t().card.title({ start: false, count: 1, stars })}
                        </Btn>
                    )}
                </For>
                <Show when={library().systems.length}>
                    <h3>{t().left.saved}</h3>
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

/** Where in the shown galaxy the system of a card is. */
const FoundHere: Component<{ match: CardMatch }> = (props) => {
    const MOST = 3
    // Its own system first, then others that would do as well.
    const stars = () => [...new Set([...props.match.taken, ...props.match.all])]
    return (
        <p class="cd-at">
            <Show when={stars().length} fallback={t().left.notHere}>
                <For each={stars().slice(0, MOST)}>
                    {(i) => (
                        <button type="button" onClick={() => choose(i)}>
                            {galaxy()?.stars[i]?.name}
                        </button>
                    )}
                </For>
                <Show when={stars().length > MOST}>
                    <span>{t().left.andMore(stars().length - MOST)}</span>
                </Show>
            </Show>
        </p>
    )
}

const CardItem: Component<{ card: Card }> = (props) => {
    const here = () =>
        matches()?.[state.cards.findIndex((c) => c.id === props.card.id)]
    const v = () => props.card.variants[0]!
    const keys = () => [
        ...new Set([
            ...wantedKeys(v().wanted),
            ...v().slots.flatMap((s) => wantedKeys(s.wanted)),
        ]),
    ]
    const bad = createMemo(() => isImpossible(props.card))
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
                        {cardName(props.card)}
                    </b>
                    <Show when={!props.card.start}>
                        <span>{distText(v())}</span>
                    </Show>
                    <For each={linkFacts(props.card)}>
                        {(l) => <span>{t().card.link(l)}</span>}
                    </For>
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
                                alt={t().resources[k]}
                                title={t().resources[k]}
                            />
                        )}
                    </For>
                    <Show when={keys().length > 7}>
                        <span>+{keys().length - 7}</span>
                    </Show>
                    <Show when={v().planets}>
                        <span>
                            {t().card.planets(v().planets, v().exactPlanets)}
                        </span>
                    </Show>
                    <Show when={v().slots.some((s) => s.tidal)}>
                        <span>{t().card.locked}</span>
                    </Show>
                    <Show when={props.card.variants.length > 1}>
                        <span class="or">
                            {t().card.orMore(props.card.variants.length - 1)}
                        </span>
                    </Show>
                    <Show when={bad()}>
                        <span class="warn">{t().card.impossible}</span>
                    </Show>
                </span>
            </button>
            <Show when={page() === "galaxy" && here()}>
                {(m) => <FoundHere match={m()} />}
            </Show>
            <button
                type="button"
                class="fx-x"
                aria-label={t().card.removeNamed(cardTitle(props.card))}
                title={t().card.remove}
                onClick={() => removeCard(props.card.id)}
            />
        </li>
    )
}

const Left: Component = () => (
    <aside class="fx-left">
        <div class="fx-scroll">
            <Head title={t().left.title}>
                <Show when={state.cards.length}>
                    <SaveBox
                        label={t().left.save}
                        title={t().left.saveAs}
                        section="galaxies"
                        name={nameForGalaxy}
                        onSave={saveGalaxy}
                    />
                    <button type="button" onClick={removeAllCards}>
                        {t().left.clear}
                    </button>
                </Show>
            </Head>
            <ul class="cds">
                <For each={state.cards}>{(c) => <CardItem card={c} />}</For>
            </ul>
            <AddSystem />
        </div>
        <SearchBox />
    </aside>
)

// ---------- middle: the open card ----------

type Why = ReturnType<typeof createWhy>

const StarPicker: Component<{ spec: Spec; why: Why }> = (props) => {
    const groups = ["main", "giant", "remnant"] as const
    return (
        <div class="sp">
            <For each={groups}>
                {(group) => (
                    <div class="sp-g">
                        <h3>{t().starGroups[group]}</h3>
                        <div>
                            <For each={STARS.filter((s) => s.group === group)}>
                                {(s) => (
                                    <Btn
                                        class="sp-s"
                                        classList={{
                                            on: props.spec.stars.includes(
                                                s.kind,
                                            ),
                                        }}
                                        on={props.spec.stars.includes(s.kind)}
                                        name={t().stars[s.kind].name}
                                        aria-label={t().stars[s.kind].name}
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
                                        <span>{t().stars[s.kind].short}</span>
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

/** Limits of a new distance between two systems. */
const NEW_LINK = { minDist: 0, maxDist: 10 }

/** How far the system is from those on other cards. */
const Links: Component<{ card: Card }> = (props) => {
    const others = () =>
        state.cards.filter(
            (c) => !c.start && (c.id !== props.card.id || c.count > 1),
        )
    const link = (c: Card) => linkBetween(props.card, c)
    const name = (c: Card) =>
        c.id === props.card.id ? t().editor.eachOther : cardName(c)
    return (
        <>
            <Head title={t().editor.links}>
                {others().length ? t().editor.linksHint : ""}
            </Head>
            <Show
                when={others().length}
                fallback={<p class="fx-hint">{t().editor.noLinks}</p>}
            >
                <div class="ln">
                    <For each={others()}>
                        {(c) => (
                            <Btn
                                on={!!link(c)}
                                classList={{ on: !!link(c) }}
                                onClick={() =>
                                    setLink(c.id, link(c) ? null : NEW_LINK)
                                }
                            >
                                <svg
                                    width="26"
                                    height="26"
                                    viewBox="-13 -13 26 26"
                                >
                                    <StarPicture
                                        stars={c.variants[0]!.stars}
                                        r={7}
                                    />
                                </svg>
                                {name(c)}
                            </Btn>
                        )}
                    </For>
                </div>
                <For each={others()}>
                    {(c) => (
                        <Show when={link(c)}>
                            {(l) => (
                                <div class="ln-r">
                                    <span>
                                        <b>{name(c)}</b>
                                        {distText(l())}
                                    </span>
                                    <DistanceRuler
                                        from={name(c)}
                                        min={l().minDist}
                                        max={l().maxDist}
                                        onChange={(minDist, maxDist) =>
                                            setLink(c.id, { minDist, maxDist })
                                        }
                                    />
                                </div>
                            )}
                        </Show>
                    )}
                </For>
            </Show>
        </>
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
                    {t().editor.any}
                </button>
                <For each={[1, 2, 3, 4, 5, 6]}>
                    {(n) => (
                        <Btn
                            class="num"
                            classList={{ on: props.spec.planets === n }}
                            on={props.spec.planets === n}
                            name={t().editor.planetCount(n)}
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
                    why={props.spec.planets ? null : t().limits.chooseNumber}
                    onClick={() => editSpec((v) => (v.exactPlanets = false))}
                >
                    {t().editor.orMore}
                </Btn>
                <Btn
                    classList={{ on: props.spec.exactPlanets }}
                    on={props.spec.exactPlanets}
                    why={props.why.exact()}
                    onClick={() => editSpec((v) => (v.exactPlanets = true))}
                >
                    {t().editor.exactly}
                </Btn>
            </div>
        </div>
    )
}

/** Most systems that one card can ask for. */
const MAX_COUNT = 10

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
                {t().more.title}
                <Show when={used()}>
                    <span>{t().more.used(used())}</span>
                </Show>
            </summary>
            <div class="more-g">
                <Stepper
                    label={t().more.luminosity}
                    value={m().luminosity}
                    min={0}
                    max={2.7}
                    step={0.1}
                    prefix="≥ "
                    none={t().more.any}
                    why={(n) => props.why.more({ luminosity: n })}
                    top={t().more.luminosityTop}
                    onChange={(n) => editSpec((v) => (v.more.luminosity = n))}
                />
                <Stepper
                    label={t().more.dyson}
                    value={m().dyson}
                    min={0}
                    max={6}
                    step={0.25}
                    prefix="≥ "
                    unit={t().more.dysonUnit}
                    none={t().more.any}
                    why={(n) => props.why.more({ dyson: n })}
                    top={t().more.dysonTop}
                    onChange={(n) => editSpec((v) => (v.more.dyson = n))}
                />
                <Stepper
                    label={t().more.inDyson}
                    value={m().inDyson}
                    min={0}
                    max={MAX_PLANETS}
                    prefix="≥ "
                    none={t().more.any}
                    why={(n) => props.why.more({ inDyson: n })}
                    top={t().more.planetsTop}
                    onChange={(n) => editSpec((v) => (v.more.inDyson = n))}
                />
                <Stepper
                    label={t().more.locked}
                    value={m().tidal}
                    min={0}
                    max={MAX_PLANETS}
                    prefix="≥ "
                    none={t().more.any}
                    why={(n) => props.why.more({ tidal: n })}
                    top={t().more.planetsTop}
                    onChange={(n) => editSpec((v) => (v.more.tidal = n))}
                />
                <Stepper
                    label={t().more.hives}
                    value={m().hives ?? -1}
                    min={-1}
                    max={8}
                    prefix="≤ "
                    none={t().more.any}
                    top={t().more.hivesTop}
                    onChange={(n) =>
                        editSpec((v) => (v.more.hives = n < 0 ? null : n))
                    }
                />
                <Show when={!props.card.start}>
                    <Stepper
                        label={t().more.count}
                        value={props.card.count}
                        min={1}
                        max={MAX_COUNT}
                        prefix="≥ "
                        why={props.why.count}
                        top={t().more.countTop(MAX_COUNT)}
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
        if (!g) return null
        // Planets of the same name are said once.
        const any = new Map(
            g.planets.map((s) => [
                nameOn(props.spec, s),
                !s.kinds.length || isAnyGiant(s),
            ]),
        )
        const from = [...any].map(([name, any]) => ({ name, any }))
        return { ...g, from: t().editor.askedOn(from) }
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
                                    {t().editor.option(i() + 1)}
                                </button>
                            )}
                        </For>
                        <button
                            type="button"
                            onClick={() => removeVariant(state.variant)}
                        >
                            {t().editor.removeOption}
                        </button>
                    </Show>
                    <button
                        type="button"
                        title={t().editor.addOptionTip}
                        onClick={addVariant}
                    >
                        {t().editor.addOption}
                    </button>
                    <Show when={!props.card.start}>
                        <Btn
                            why={whyNoCard(needOf(props.card))}
                            onClick={() => copyCard(props.card.id)}
                        >
                            {t().editor.duplicate}
                        </Btn>
                    </Show>
                    <SaveBox
                        label={t().editor.save}
                        title={t().editor.saveAs}
                        section="systems"
                        note={
                            linksOf(props.card).some(
                                ({ other }) => other.id !== props.card.id,
                            )
                                ? t().saved.linksNote
                                : null
                        }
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
                    ? t().join(wrong())
                    : sentence(props.card, props.spec)}
            </p>

            <Show
                when={!props.card.start}
                fallback={
                    <>
                        <Head title={t().editor.startTitle} />
                        <p class="fx-hint">{t().editor.start}</p>
                    </>
                }
            >
                <Head title={t().editor.star}>
                    {props.spec.stars.length
                        ? t().editor.anySelected
                        : t().editor.anyStar}
                </Head>
                <StarPicker spec={props.spec} why={why} />
                <Head title={t().editor.distance}>{distText(props.spec)}</Head>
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
                <Links card={props.card} />
                <div class="ed-row">
                    <h2>{t().editor.planets}</h2>
                    <PlanetCount spec={props.spec} why={why} />
                </div>
            </Show>

            <Head title={t().editor.resources}>{t().editor.resourcesHint}</Head>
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
                <small>{t().card.locked}</small>
            </Show>
        </span>
        <span class="pls-i">
            <For each={wantedKeys(props.slot.wanted).slice(0, 4)}>
                {(k) => (
                    <img src={resourceInfo(k).icon} alt={t().resources[k]} />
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
                name={t().planet.addMoon}
                why={props.why.addMoon(props.giant.id)}
                onClick={() => addMoon(props.giant.id)}
            >
                <b>+</b> {t().planet.addMoon}
            </Btn>
        </li>
    </ul>
)

/** Which giant the open planet orbits. */
const OrbitPicker: Component<{ slot: Slot; why: Why }> = (props) => {
    const giants = () => giantsOf(currentSpec()!)
    const whyNew = () => props.why.orbit(props.slot.id, "new")
    const newName = () =>
        giants().length ? t().planet.anotherGiant : t().planet.newGiant
    return (
        <div class="ob">
            <Btn
                on={props.slot.around === null}
                classList={{ on: props.slot.around === null }}
                tip={t().planet.anyOrbitTip}
                onClick={() => setOrbit(null)}
            >
                {t().planet.anyOrbit}
            </Btn>
            <For each={giants()}>
                {(g) => (
                    <Btn
                        on={props.slot.around === g.id}
                        classList={{ on: props.slot.around === g.id }}
                        name={t().planet.moonOf(nameOn(currentSpec()!, g))}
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
                tip={t().planet.newGiantTip}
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
                                <Around text={t().planet.moonOf}>
                                    <button
                                        type="button"
                                        onClick={() => setState("slot", g().id)}
                                    >
                                        {nameOn(currentSpec()!, g())}
                                    </button>
                                </Around>
                            </span>
                        )}
                    </Show>
                    <button type="button" onClick={() => removeSlot(slot().id)}>
                        {moons().length
                            ? t().planet.removeWithMoons(moons().length)
                            : host()
                              ? t().planet.removeMoon
                              : t().planet.remove}
                    </button>
                </div>
            </div>
            <Show
                when={isGiant(slot())}
                fallback={
                    <>
                        <Head title={t().planet.orbits} />
                        <OrbitPicker slot={slot()} why={why} />
                    </>
                }
            >
                <Head title={t().planet.moons} />
                <MoonList giant={slot()} why={why} />
            </Show>
            <Head title={t().planet.type}>
                <Show when={slot().kinds.length} fallback={t().planet.anyType}>
                    <button type="button" onClick={() => setKinds(() => [])}>
                        {moons().length
                            ? t().planet.anyGiant
                            : t().planet.anyType}
                    </button>
                </Show>
            </Head>
            <div class="pk">
                <For each={PLANET_GROUPS}>
                    {(g) => (
                        <>
                            <h3>{t().kindGroups[g.group]}</h3>
                            <div class="pk-g">
                                <For each={g.kinds}>
                                    {(k) => (
                                        <Btn
                                            classList={{
                                                on: slot().kinds.includes(k.id),
                                            }}
                                            on={slot().kinds.includes(k.id)}
                                            name={t().kinds[k.id]}
                                            why={why.slot(
                                                slot().id,
                                                { kinds: [] },
                                                { kinds: [k.id] },
                                            )}
                                            onClick={() =>
                                                setKinds((kinds) =>
                                                    toggle(kinds, k.id),
                                                )
                                            }
                                        >
                                            <svg
                                                width="44"
                                                height="44"
                                                viewBox="-22 -22 44 44"
                                            >
                                                <PlanetPicture
                                                    kinds={[k.id]}
                                                    r={k.giant ? 18 : 15}
                                                />
                                            </svg>
                                            <span>{t().kinds[k.id]}</span>
                                        </Btn>
                                    )}
                                </For>
                            </div>
                        </>
                    )}
                </For>
            </div>
            <Head title={t().planet.resources} />
            <ResourcePicker
                compact
                wanted={slot().wanted}
                why={whyResource}
                edit={(fn) => editSlot((s) => fn(s.wanted))}
            />
            <Head title={t().planet.rotation} />
            <div class="tg">
                <Btn
                    role="switch"
                    aria-checked={slot().tidal}
                    classList={{ on: slot().tidal }}
                    on={slot().tidal}
                    name={t().planet.locked}
                    why={why.slot(slot().id, { tidal: false }, { tidal: true })}
                    onClick={() => editSlot((s) => (s.tidal = !s.tidal))}
                >
                    <i />
                    <span>
                        {t().planet.locked}
                        <small>{t().planet.lockedNote}</small>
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
            <Head title={t().planet.listTitle} />
            <Show
                when={currentSpec()?.slots.length}
                fallback={<p class="fx-hint">{t().planet.listEmpty}</p>}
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
                <b>+</b> {t().planet.add}
            </Btn>
            <Head title={t().planet.matchTitle} />
            <p class="fx-hint">{t().planet.match}</p>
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
                <b>{t().app}</b>
                <nav>
                    <button
                        type="button"
                        classList={{ on: page() === "cards" }}
                        aria-current={page() === "cards" ? "page" : undefined}
                        onClick={() => setPage("cards")}
                    >
                        {t().top.systems}
                    </button>
                    <button
                        type="button"
                        classList={{ on: page() === "results" }}
                        aria-current={page() === "results" ? "page" : undefined}
                        onClick={() => setPage("results")}
                    >
                        {t().top.results}
                        <Show when={run() && found().length}>
                            <small class="num">{found().length}</small>
                        </Show>
                    </button>
                    <button
                        type="button"
                        classList={{ on: page() === "galaxy" }}
                        aria-current={page() === "galaxy" ? "page" : undefined}
                        onClick={() => setPage("galaxy")}
                    >
                        {t().top.galaxy}
                    </button>
                    <button
                        type="button"
                        classList={{ on: page() === "saved" }}
                        aria-current={page() === "saved" ? "page" : undefined}
                        onClick={() => setPage("saved")}
                    >
                        {t().top.saved}
                    </button>
                </nav>
                <label>
                    {t().top.stars}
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
                    {t().top.resources}
                    <select
                        value={state.resources}
                        onChange={(e) =>
                            setState("resources", +e.currentTarget.value)
                        }
                    >
                        <For each={RESOURCE_RATES}>
                            {(n) => (
                                <option value={n}>
                                    {n === 100 ? t().top.infinite : `${n}×`}
                                </option>
                            )}
                        </For>
                    </select>
                </label>
                <Show when={LANGUAGES.length > 1}>
                    <label>
                        {t().top.language}
                        <select
                            value={language()}
                            onChange={async (e) => {
                                const box = e.currentTarget
                                await chooseLanguage(box.value)
                                // It may not have loaded.
                                box.value = language()
                            }}
                        >
                            <For each={LANGUAGES}>
                                {(l) => (
                                    <option value={l.code} lang={l.code}>
                                        {l.name}
                                    </option>
                                )}
                            </For>
                        </select>
                    </label>
                </Show>
            </header>
            <main class="fx-shell" classList={{ galaxy: page() === "galaxy" }}>
                <Left />
                <section class="fx-mid">
                    <GalaxyPage />
                    <Show when={page() === "results"}>
                        <ResultsPage />
                    </Show>
                    <Show when={page() === "saved"}>
                        <SavedPage />
                    </Show>
                    <Show when={page() === "cards"}>
                        <Show
                            when={currentCard()}
                            keyed
                            fallback={
                                <div class="fx-empty">
                                    <h1>{t().left.emptyTitle}</h1>
                                    <p>{t().left.empty}</p>
                                    <AddSystem />
                                    <Show when={library().galaxies.length}>
                                        <button
                                            type="button"
                                            class="fx-link"
                                            onClick={() => setPage("saved")}
                                        >
                                            {t().left.openSaved}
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
                        <Show when={page() === "results"}>
                            <SearchPanel />
                        </Show>
                        <Show when={page() === "galaxy"}>
                            <StarPanel />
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
