// The galaxy of one seed: its map in the middle, the chosen system on the right.
import {
    Component,
    For,
    Show,
    batch,
    createEffect,
    createMemo,
    createSignal,
    on,
    onCleanup,
    onMount,
    untrack,
} from "solid-js"
import { Range, StarMap, createStarMap } from "./dspbp/starmap"
import {
    Amount,
    MapPlanet,
    MapStar,
    amountText,
    busy,
    choose,
    chosenStar,
    failed,
    galaxy,
    generateGalaxy,
    inside,
    matchCards,
    matches,
    planet,
    randomSeed,
    readSeed,
    seed,
    setInside,
    setPlanet,
    setSeed,
    star,
} from "./galaxy"
import { RESOURCES, STARS, resourceInfo } from "./game"
import { language, t } from "./lang"
import { page } from "./library"
import { INFINITE, cardName, setState, state } from "./model"
import { Check, Head, useWidth } from "./controls"
import { FoundSteps, chooseFound } from "./Results"
import { query } from "./search"
import { seedSky } from "./Sky"
import { Sprite } from "./SystemDrawing"
import { PLANET_PAD, planetImage, starImage, starPad } from "./sprites"

const RANGES: Range[] = ["system", "6", "12", "all"]
/** While a seed is being typed, nothing is generated. */
const TYPING = 450

const round = (n: number, digits: number) => +n.toFixed(digits)
const aboutStar = (s: MapStar) =>
    t().galaxy.about(s.kind, s.index ? round(s.distance, 1) : null)

const amountOf = (a: Amount) => amountText(a, galaxy()?.resources === INFINITE)
/** Everything that a system can have, always in the same order. */
const GROUPS = [
    { name: "basic", from: ["common"] },
    { name: "rare", from: ["rare"] },
    { name: "other", from: ["gas", "ocean"] },
].map(({ name, from }) => ({
    name: name as "basic" | "rare" | "other",
    resources: RESOURCES.filter((r) => from.includes(r.group)),
}))
const amountTip = (a: Amount) => `${t().resources[a[0]]}: ${amountOf(a)}`

// ---------- the map ----------

const wish = () => ({
    seed: seed(),
    starCount: state.starCount,
    resources: state.resources,
})

/** The map from the last time it was made; the panel uses it too. */
const [map, setMap] = createSignal<StarMap | null>(null)

const SeedInput: Component = () => {
    const [bad, setBad] = createSignal(false)
    let input!: HTMLInputElement
    let timer = 0
    const read = () => {
        clearTimeout(timer)
        const found = readSeed(input.value)
        setBad(!found && !!input.value.trim())
        if (!found) return false
        batch(() => {
            setSeed(found.seed)
            if (found.starCount) setState("starCount", found.starCount)
            if (found.resources) setState("resources", found.resources)
        })
        return true
    }
    /** Shows the seed that is on the map. */
    const settle = () => {
        read()
        setBad(false)
        input.value = String(seed())
    }
    createEffect(() => {
        const now = String(seed())
        if (document.activeElement !== input) input.value = now
    })
    onCleanup(() => clearTimeout(timer))
    return (
        <label class="gx-seed" classList={{ bad: bad() }}>
            <span>{t().galaxy.seed}</span>
            <input
                ref={input}
                class="num"
                inputmode="numeric"
                autocomplete="off"
                spellcheck={false}
                title={t().galaxy.seedHint}
                aria-invalid={bad()}
                onFocus={(e) => e.currentTarget.select()}
                onInput={() => {
                    clearTimeout(timer)
                    timer = window.setTimeout(read, TYPING)
                }}
                onKeyDown={(e) => {
                    if (e.isComposing) return
                    if (e.key === "Enter" && read()) {
                        settle()
                        input.select()
                    }
                }}
                onBlur={settle}
            />
        </label>
    )
}

const MapBox: Component = () => {
    let box!: HTMLDivElement
    const [range, setRange] = createSignal<Range>("12")
    const [lines, setLines] = createSignal(true)
    const [rare, setRare] = createSignal(true)
    onMount(() => {
        const made = createStarMap(box, {
            texts: {
                lightYears: (n) => t().galaxy.lightYears(n),
                about: aboutStar,
                planet: (p) => t().galaxy.planet(p.numeral, p.kind),
                icon: (key) => resourceInfo(key).icon,
            },
            onStar: choose,
            onPlanet: setPlanet,
            onInside: setInside,
            onRange: setRange,
        })
        setMap(made)
        onCleanup(() => {
            setMap(null)
            made.dispose()
        })
        createEffect(
            on(galaxy, (g, old) => {
                if (!g) return
                seedSky(g.seed)
                const same =
                    old?.seed === g.seed && old.starCount === g.starCount
                made.setGalaxy(g, same)
                chooseFound(g.seed)
            }),
        )
        createEffect(() =>
            made.setMarks((matches() ?? []).flatMap((m) => m.all)),
        )
        createEffect(on(star, (i) => made.choose(i), { defer: true }))
        createEffect(on(planet, (i) => made.choosePlanet(i), { defer: true }))
        createEffect(on(language, () => made.rewrite(), { defer: true }))
        createEffect(() => made.setLines(lines()))
        createEffect(() => made.setRare(rare()))
    })
    return (
        <>
            <div class="gx-stage">
                <div
                    class="gx-map"
                    ref={box}
                    tabindex="0"
                    role="application"
                    aria-label={t().galaxy.map}
                />
                <Show when={inside() && chosenStar()}>
                    {(s) => (
                        <button
                            type="button"
                            class="gx-back gx-over"
                            onClick={() => map()?.leave()}
                        >
                            <i /> <b>{s().name}</b>
                            <span>{t().galaxy.leave}</span>
                        </button>
                    )}
                </Show>
                <Show when={failed()}>
                    <div class="gx-failed">
                        <p>{t().galaxy.failed}</p>
                        <button
                            type="button"
                            onClick={() => generateGalaxy(wish())}
                        >
                            {t().galaxy.retry}
                        </button>
                    </div>
                </Show>
            </div>
            <div class="gx-foot">
                <div class="gx-views">
                    <span>{t().galaxy.view}</span>
                    <For each={RANGES}>
                        {(r) => (
                            <button
                                type="button"
                                classList={{ on: range() === r }}
                                aria-pressed={range() === r}
                                onClick={() => map()?.show(r)}
                            >
                                {t().galaxy.views[r]}
                            </button>
                        )}
                    </For>
                </div>
                <div class="gx-types">
                    <span>{t().galaxy.types}</span>
                    <For each={STARS.filter((s) => s.group === "main")}>
                        {(s) => (
                            <span title={t().stars[s.kind].name}>
                                <i style={{ background: s.color }} />
                                {t().stars[s.kind].short}
                            </span>
                        )}
                    </For>
                </div>
                <div class="gx-checks">
                    <Check text={t().galaxy.rare} on={rare()} set={setRare} />
                    <Check
                        text={t().galaxy.lines}
                        on={lines()}
                        set={setLines}
                    />
                </div>
            </div>
        </>
    )
}

const Whole: Component = () => {
    createEffect(() => {
        const w = wish()
        // Also when a galaxy arrives that is no longer wanted.
        galaxy()
        if (page() === "galaxy") untrack(() => generateGalaxy(w))
    })
    createEffect(() => {
        const [g, q] = [galaxy(), query()]
        // The cards may ask for a galaxy that is still on its way.
        if (
            g &&
            page() === "galaxy" &&
            g.starCount === q.game.starCount &&
            g.resources === q.game.resourceMultiplier
        )
            matchCards(g, q)
    })
    return (
        <div class="gx" hidden={page() !== "galaxy"}>
            <div class="gx-top">
                <SeedInput />
                <button type="button" onClick={randomSeed}>
                    {t().galaxy.random}
                </button>
                <span class="gx-busy" classList={{ on: busy() }}>
                    {t().galaxy.generating}
                </span>
                <FoundSteps />
            </div>
            <MapBox />
        </div>
    )
}

export const GalaxyPage: Component = () => {
    // Made on the first visit, then only hidden, so that it stays as it was.
    const visited = createMemo<boolean>((was) => was || page() === "galaxy")
    return (
        <Show when={visited()}>
            <Whole />
        </Show>
    )
}

// ---------- the chosen system ----------

/** A real system in columns: each planet and each moon with its resources under
 *  it. Moons follow their giant, in one frame with it. */
const SystemPreview: Component<{ star: MapStar; width: number }> = (props) => {
    const STAR = 21
    const [PLANET, GIANT, MOON] = [11, 17, 8]
    /** Icons side by side in a column, their size and from one to the next. As
     *  many as possible, but columns must not run into each other. */
    const ICONS = [
        [4, 16, 20],
        [3, 16, 20],
        [2, 16, 20],
        [2, 13, 15],
    ] as const
    /** Between the icons of two columns. */
    const GAP = 14
    const Y = 66
    const TOP = Y + GIANT + 9
    const radius = (p: MapPlanet) =>
        p.giant ? GIANT : p.around === null ? PLANET : MOON
    const layout = createMemo(() => {
        const near = (a: MapPlanet, b: MapPlanet) => a.orbit - b.orbit
        const { planets } = props.star
        const moonsOf = (p: MapPlanet) =>
            planets.filter((m) => m.around === p.index).sort(near)
        const families = planets
            .filter((p) => p.around === null)
            .sort(near)
            .map((p) => [p, ...moonsOf(p)])
        const fits = ICONS.map(([across, icon, pitch]) => {
            const wide = (across - 1) * pitch + icon
            const first = STAR * 2 + 18 + wide / 2
            const room = props.width - first - wide / 2 - 2
            const step = Math.min(96, room / Math.max(1, planets.length - 1))
            return { across, icon, pitch, wide, first, step, gap: step - wide }
        })
        const fit = fits.find((f) => f.gap >= GAP) ?? fits.at(-1)!
        const { across, pitch, wide, first, step } = fit
        const most = Math.max(...planets.map((p) => p.has.length), 0)
        const bottom = TOP + Math.ceil(most / across) * pitch
        /** Of the frame around a giant and its moons. */
        const edge = Math.min(8, fit.gap / 2 - 1)
        let i = 0
        /** Where the line from the star goes on. */
        let from = STAR + 6
        const list = families.map((family) => {
            const all = family.map((p) => ({ p, x: first + step * i++ }))
            const [x, end] = [all[0]!.x, all.at(-1)!.x]
            const line = [from, x] as const
            const left = x - wide / 2 - edge
            const right = end + wide / 2 + edge
            from = all.length > 1 ? right : x
            return { all, x, end, line, left, right }
        })
        return { list, ...fit, bottom, height: bottom + 10 }
    })
    /** A part of the circle around `from` that ends at `x`. */
    const arc = (from: number, x: number, reach: number) => {
        const R = x - from
        const a = Math.asin(Math.min(1, reach / R))
        const [ex, ey] = [from + R * Math.cos(a), Y - R * Math.sin(a)]
        return `M${ex} ${ey}A${R} ${R} 0 0 1 ${x} ${Y}`
    }
    const Icons: Component<{ of: MapPlanet; y: number }> = (p) => (
        <For each={p.of.has}>
            {(a, i) => {
                const place = () => {
                    const { across: n, icon, pitch } = layout()
                    const row = Math.floor(i() / n)
                    const inRow = Math.min(n, p.of.has.length - row * n)
                    return {
                        x: ((i() % n) - inRow / 2) * pitch + (pitch - icon) / 2,
                        y: p.y + row * pitch,
                    }
                }
                return (
                    <image
                        href={resourceInfo(a[0]).icon}
                        width={layout().icon}
                        height={layout().icon}
                        x={place().x}
                        y={place().y}
                        data-tip={amountTip(a)}
                    />
                )
            }}
        </For>
    )
    const Body: Component<{ of: MapPlanet; r: number }> = (p) => (
        <g
            class="dr-planet"
            classList={{ on: planet() === p.of.index }}
            role="button"
            tabindex="0"
            aria-label={t().galaxy.planet(p.of.numeral, p.of.kind)}
            data-tip={t().galaxy.planet(p.of.numeral, p.of.kind)}
            onClick={() => setPlanet(p.of.index)}
            onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return
                e.preventDefault()
                setPlanet(p.of.index)
            }}
        >
            <circle r={p.r + 5} class="dr-hit" />
            <circle r={p.r + 4} class="dr-ring" />
            <Sprite href={planetImage(p.of.theme)} r={p.r} pad={PLANET_PAD} />
        </g>
    )
    return (
        <svg
            class="dr large gx-pre"
            width={props.width}
            height={layout().height}
            viewBox={`0 0 ${props.width} ${layout().height}`}
            onDblClick={() => map()?.enter()}
        >
            <For each={layout().list}>
                {(f) => (
                    <>
                        <path
                            class="dr-axis"
                            d={`M${f.line[0]} ${Y}H${f.line[1]}`}
                        />
                        <path class="dr-orbit" d={arc(STAR + 6, f.x, 50)} />
                        <Show when={f.all.length > 1}>
                            <rect
                                class="gx-family"
                                x={f.left}
                                y={Y - GIANT - 25}
                                width={f.right - f.left}
                                height={layout().bottom - Y + GIANT + 29}
                                rx="4"
                            />
                            <path class="gx-tie" d={`M${f.x} ${Y}H${f.end}`} />
                            <For each={f.all.slice(1)}>
                                {(m) => (
                                    <path
                                        class="dr-orbit"
                                        d={arc(f.x, m.x, 15)}
                                    />
                                )}
                            </For>
                        </Show>
                    </>
                )}
            </For>
            <g class="dr-star" transform={`translate(${STAR + 6} ${Y})`}>
                <Sprite
                    href={starImage(props.star.kind, false)}
                    r={STAR}
                    pad={starPad(props.star.kind)}
                />
            </g>
            <For each={layout().list.flatMap((f) => f.all)}>
                {({ p, x }) => (
                    <g transform={`translate(${x} ${Y})`}>
                        <text class="dr-note" y={-radius(p) - 9}>
                            {p.numeral}
                        </text>
                        <Body of={p} r={radius(p)} />
                        <Icons of={p} y={TOP - Y} />
                    </g>
                )}
            </For>
        </svg>
    )
}

const PlanetRow: Component<{ star: MapStar; of: MapPlanet }> = (props) => {
    let row!: HTMLLIElement
    const chosen = () => planet() === props.of.index
    createEffect(
        on(
            chosen,
            (yes) => {
                if (!yes) return
                // Not at once: the preview must stay in place for the second
                // half of a double click.
                const timer = setTimeout(
                    () =>
                        row.scrollIntoView({
                            block: "nearest",
                            behavior: "smooth",
                        }),
                    350,
                )
                onCleanup(() => clearTimeout(timer))
            },
            { defer: true },
        ),
    )
    const notes = () => {
        const host = props.star.planets[props.of.around ?? -1]
        return [
            host && t().galaxy.moonOf(host.numeral),
            props.of.locked && t().card.locked,
            !props.star.index &&
                props.of.kind === "Mariterra" &&
                t().galaxy.startsHere,
        ].filter(Boolean)
    }
    return (
        <li class="gx-planet" classList={{ on: chosen() }} ref={row}>
            <button
                type="button"
                aria-pressed={chosen()}
                onClick={() => setPlanet(chosen() ? null : props.of.index)}
            >
                <svg width="36" height="36" viewBox="-18 -18 36 36">
                    <Sprite
                        href={planetImage(props.of.theme)}
                        r={props.of.giant ? 15 : 12}
                        pad={PLANET_PAD}
                    />
                </svg>
                <span>
                    <b>{t().galaxy.planet(props.of.numeral, props.of.kind)}</b>
                    <Show when={notes().length}>
                        <small>{notes().join(", ")}</small>
                    </Show>
                </span>
            </button>
            <ul>
                <For each={props.of.has}>
                    {(a) => (
                        <li data-tip={amountTip(a)}>
                            <img
                                src={resourceInfo(a[0]).icon}
                                alt={t().resources[a[0]]}
                            />
                            <span class="num">{amountOf(a)}</span>
                        </li>
                    )}
                </For>
            </ul>
        </li>
    )
}

/** All resources of the whole system, also those that it does not have. */
const SystemResources: Component<{ star: MapStar }> = (props) => {
    const amount = (key: Amount[0]) => props.star.has.find((a) => a[0] === key)
    return (
        <For each={GROUPS}>
            {(g) => (
                <>
                    <h3 class="gx-group">{t().galaxy.groups[g.name]}</h3>
                    <ul class="gx-has">
                        <For each={g.resources}>
                            {(r) => (
                                <li classList={{ no: !amount(r.key) }}>
                                    <i>
                                        <img src={r.icon} alt="" />
                                        <Show when={!amount(r.key)}>
                                            <svg
                                                viewBox="0 0 24 24"
                                                aria-hidden="true"
                                            >
                                                <path d="M4 4L20 20M20 4L4 20" />
                                            </svg>
                                        </Show>
                                    </i>
                                    <span>
                                        <Show
                                            when={amount(r.key)}
                                            fallback={<b>{t().galaxy.none}</b>}
                                        >
                                            {(a) => (
                                                <b class="num">
                                                    {amountOf(a())}
                                                </b>
                                            )}
                                        </Show>
                                        {t().resources[r.key]}
                                    </span>
                                </li>
                            )}
                        </For>
                    </ul>
                </>
            )}
        </For>
    )
}

/** Where in the shown galaxy the wanted systems are. */
const FoundHere: Component = () => {
    const MOST = 3
    return (
        <Show when={matches()?.length && state.cards.length}>
            <Head title={t().galaxy.wanted} />
            <ul class="gx-at">
                <For each={state.cards}>
                    {(card, i) => {
                        // Its own system first, then others that would do as well.
                        const stars = () => {
                            const m = matches()?.[i()]
                            return m ? [...new Set([...m.taken, ...m.all])] : []
                        }
                        return (
                            <li>
                                <span>{cardName(card)}</span>
                                <span>
                                    <For each={stars().slice(0, MOST)}>
                                        {(n) => (
                                            <button
                                                type="button"
                                                classList={{ on: star() === n }}
                                                onClick={() => choose(n)}
                                            >
                                                {galaxy()?.stars[n]?.name}
                                            </button>
                                        )}
                                    </For>
                                    <Show when={stars().length > MOST}>
                                        {t().left.andMore(
                                            stars().length - MOST,
                                        )}
                                    </Show>
                                    <Show when={!stars().length}>
                                        {t().left.notHere}
                                    </Show>
                                </span>
                            </li>
                        )
                    }}
                </For>
            </ul>
        </Show>
    )
}

export const StarPanel: Component = () => {
    let body!: HTMLDivElement
    const width = useWidth(() => body)
    return (
        <div ref={body}>
            <FoundHere />
            <Show when={chosenStar()} keyed>
                {(s) => (
                    <>
                        <div class="gx-name">
                            <h1>{s.name}</h1>
                            <Show when={!inside()}>
                                <button
                                    type="button"
                                    onClick={() => map()?.enter()}
                                >
                                    {t().galaxy.enter}
                                </button>
                            </Show>
                            <p>{aboutStar(s)}</p>
                        </div>
                        <dl class="gx-facts">
                            <div>
                                <dt>{t().galaxy.luminosity}</dt>
                                <dd class="num">{round(s.luminosity, 3)}</dd>
                            </div>
                            <div>
                                <dt>{t().galaxy.distance}</dt>
                                <dd class="num">
                                    {t().galaxy.lightYears(
                                        round(s.distance, 1),
                                    )}
                                </dd>
                            </div>
                            <div>
                                <dt>{t().galaxy.dyson}</dt>
                                <dd class="num">
                                    {t().galaxy.au(round(s.dyson, 2))}
                                </dd>
                            </div>
                        </dl>
                        <div class="gx-prebox">
                            <Show when={width() > 60}>
                                <SystemPreview star={s} width={width() - 40} />
                            </Show>
                        </div>
                        <Head title={t().galaxy.resources} />
                        <SystemResources star={s} />
                        <Head title={t().galaxy.planets} />
                        <ul class="gx-planets">
                            <For each={s.planets}>
                                {(p) => <PlanetRow star={s} of={p} />}
                            </For>
                        </ul>
                    </>
                )}
            </Show>
        </div>
    )
}
