// Comparing the found galaxies: what to sort them by on the right, and what is
// written at every system.
import { Component, For, Show } from "solid-js"
import {
    Attribute,
    STAR_FACTS,
    SUMS,
    attribute,
    chosen,
    deciding,
    isRelative,
    isTooMany,
    kindIn,
    nameOf,
    pinned,
    reading,
    resourceIn,
    scope,
    setScope,
    shortAmount,
    showFacts,
    showRelative,
    showResources,
    showsFacts,
    showsResources,
    shownAs,
    sortBy,
    sorted,
    tipOf,
    togglePin,
    unpinAll,
    valueOf,
    valueOfAll,
} from "./compare"
import { Btn, Check, Head, KindPicker, ResourcePicker } from "./controls"
import { cardNames } from "./finds"
import type { MapStar } from "./galaxy"
import { RESOURCES, resourceInfo } from "./game"
import { t } from "./lang"
import { PlanetPicture } from "./SystemDrawing"

const Icon: Component<{ of: Attribute }> = (props) => (
    <>
        <Show when={kindIn(props.of)}>
            {(kind) => (
                <svg width="18" height="18" viewBox="-9 -9 18 18">
                    <PlanetPicture kinds={[kind()]} r={7} />
                </svg>
            )}
        </Show>
        <Show when={resourceIn(props.of)}>
            {(key) => <img src={resourceInfo(key()).icon} alt="" />}
        </Show>
    </>
)

// ---------- right ----------

const Pin: Component<{ of: Attribute }> = (props) => {
    const on = () => pinned().includes(props.of)
    const text = () =>
        on()
            ? t().compare.unpin(nameOf(props.of))
            : t().compare.pin(nameOf(props.of))
    return (
        <span class="cp-pin" classList={{ kept: on() }}>
            <button
                type="button"
                aria-pressed={on()}
                aria-label={text()}
                data-tip={text()}
                onClick={() => togglePin(props.of)}
            >
                <svg width="12" height="12" viewBox="0 0 12 12">
                    <path d="M3.6 1h4.8v1l-.7.6.3 2.6 1.5 1.3v1H6.6V11L6 12l-.6-1V7.5H2.5v-1L4 5.2l.3-2.6L3.6 2z" />
                </svg>
            </button>
        </span>
    )
}

export const ComparePanel: Component = () => {
    const why = () => (isTooMany() ? t().compare.tooMany : null)
    const Choice: Component<{ of: Attribute }> = (props) => (
        <div class="cp-i">
            <Btn
                classList={{ on: attribute() === props.of }}
                on={attribute() === props.of}
                why={why()}
                onClick={() => sortBy(props.of)}
            >
                {nameOf(props.of)}
            </Btn>
            <Pin of={props.of} />
        </div>
    )
    return (
        <div class="cp-sort" classList={{ down: sorted().down }}>
            <Head title={t().compare.title}>
                <Show when={pinned().length}>
                    <button type="button" onClick={unpinAll}>
                        {t().compare.unpinAll}
                    </button>
                </Show>
            </Head>
            <p class="fx-hint">{t().compare.hint}</p>
            <Show when={cardNames().length > 1}>
                <label class="cp-in" data-tip={t().compare.scopeTip}>
                    {t().compare.scope}
                    <select
                        onChange={(e) => {
                            const i = e.currentTarget.value
                            setScope(i === "" ? null : Number(i))
                        }}
                    >
                        <option value="" selected={scope() === null}>
                            {t().compare.everywhere}
                        </option>
                        <For each={cardNames()}>
                            {(name, i) => (
                                <option value={i()} selected={scope() === i()}>
                                    {name}
                                </option>
                            )}
                        </For>
                    </select>
                </label>
            </Show>
            <div class="ob cp">
                <Btn
                    classList={{ on: !attribute() }}
                    on={!attribute()}
                    onClick={() => sortBy("seed")}
                >
                    {t().compare.seed}
                </Btn>
                <For each={STAR_FACTS}>{(a) => <Choice of={a} />}</For>
            </div>
            <Head title={t().compare.resources}>
                <span
                    class="cp-m"
                    role="group"
                    aria-label={t().compare.shownAs}
                    data-tip={t().compare.shownAs}
                >
                    <button
                        type="button"
                        aria-pressed={!isRelative()}
                        onClick={() => showRelative(false)}
                    >
                        {t().compare.amounts}
                    </button>
                    <button
                        type="button"
                        aria-pressed={isRelative()}
                        onClick={() => showRelative(true)}
                    >
                        {t().compare.average}
                    </button>
                </span>
            </Head>
            <p class="fx-hint">{t().compare.sums}</p>
            <div class="ob cp">
                <For each={SUMS}>{(a) => <Choice of={a} />}</For>
            </div>
            <ResourcePicker
                compact
                noAmounts
                wanted={Object.fromEntries(
                    RESOURCES.filter((r) => attribute() === `has:${r.key}`).map(
                        (r) => [r.key, 0],
                    ),
                )}
                why={why}
                onToggle={(key) => sortBy(`has:${key}`)}
                extra={(key) => <Pin of={`has:${key}`} />}
            />
            <Head title={t().compare.kinds} />
            <KindPicker
                on={(k) => attribute() === `kind:${k}`}
                why={why}
                onToggle={(k) => sortBy(`kind:${k}`)}
                extra={(k) => <Pin of={`kind:${k}`} />}
            />
        </div>
    )
}

// ---------- above the results ----------

export const CompareBar: Component = () => (
    <div class="cp-bar">
        <Check
            text={t().compare.resources}
            on={showsResources()}
            set={showResources}
        />
        <Check text={t().compare.facts} on={showsFacts()} set={showFacts} />
        <Show when={attribute()}>
            {(by) => (
                <span>
                    {reading() === null
                        ? t().compare.sorted(nameOf(by()), sorted().down)
                        : t().compare.reading(reading()!)}
                </span>
            )}
        </Show>
    </div>
)

// ---------- in the results ----------

export const isDetailed = () =>
    showsResources() || showsFacts() || chosen().length > 0

/** What was chosen, for the whole galaxy. */
export const Values: Component<{ seed: number }> = (props) => (
    <Show when={deciding(props.seed)}>
        {(stars) => (
            <For each={chosen()}>
                {(a) => (
                    <small
                        classList={{ on: a === attribute() }}
                        data-tip={tipOf(a, stars())}
                    >
                        {shownAs(a, valueOfAll(stars(), a))}{" "}
                        <span>{nameOf(a)}</span>
                    </small>
                )}
            </For>
        )}
    </Show>
)

/** Resources in two rows, each always in the same place: ores and gases, rare
 *  ones and oceans. */
const PLACES = [
    ["common", "gas"],
    ["rare", "ocean"],
].flatMap((row) => RESOURCES.filter((r) => row.includes(r.group)))

/** The distance is already next to the name, and the planets have pictures. */
const FACTS = STAR_FACTS.filter(
    (a) => !["distance", "planets", "giants"].includes(a),
)

export const SystemFacts: Component<{ star: MapStar }> = (props) => {
    /** With what was chosen, unless it is among the resources below. */
    const facts = () => {
        const all = chosen().filter((a) => !showsResources() || !resourceIn(a))
        const others = FACTS.filter((a) => !all.includes(a))
        return showsFacts() ? [...all, ...others] : all
    }
    return (
        <span class="cp-s">
            <Show when={facts().length}>
                <span class="cp-f">
                    <For each={facts()}>
                        {(a) => {
                            const n = () => valueOf(props.star, a)
                            return (
                                <span
                                    classList={{
                                        no: !n(),
                                        on: a === attribute(),
                                    }}
                                    data-tip={tipOf(a, [props.star])}
                                >
                                    <Icon of={a} />
                                    <Show when={!kindIn(a) && !resourceIn(a)}>
                                        {nameOf(a)}{" "}
                                    </Show>
                                    <b class="num">{shownAs(a, n())}</b>
                                </span>
                            )
                        }}
                    </For>
                    <Show when={showsFacts()}>
                        <span>
                            <For each={props.star.planets}>
                                {(p) => (
                                    <svg
                                        width="18"
                                        height="18"
                                        viewBox="-9 -9 18 18"
                                        data-tip={t().kinds[p.kind]}
                                    >
                                        <PlanetPicture kinds={[p.kind]} r={7} />
                                    </svg>
                                )}
                            </For>
                        </span>
                    </Show>
                </span>
            </Show>
            <Show when={showsResources()}>
                <span class="cp-r">
                    <For each={PLACES}>
                        {(r) => {
                            const a = `has:${r.key}` as const
                            const n = () => valueOf(props.star, a)
                            return (
                                <Show
                                    when={n()}
                                    fallback={<span class="empty" />}
                                >
                                    <span
                                        classList={{
                                            on: attribute() === a,
                                            kept: pinned().includes(a),
                                        }}
                                        data-tip={
                                            r.unit
                                                ? tipOf(a, [props.star])
                                                : `${nameOf(a)}: ${t().galaxy.ocean}`
                                        }
                                    >
                                        <img src={r.icon} alt={nameOf(a)} />
                                        <b class="num">
                                            {shortAmount(r.key, n())}
                                        </b>
                                    </span>
                                </Show>
                            )
                        }}
                    </For>
                </span>
            </Show>
        </span>
    )
}
