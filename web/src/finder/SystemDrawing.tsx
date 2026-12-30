// A system card as a picture: the star on the left, wanted planets on orbits.
// Planets that are only counted ("at least 4") show as faint outlines.
import { Component, For, Show, createMemo } from "solid-js"
import { StarKind, kindOf, resourceInfo, starInfo } from "./game"
import {
    Card,
    Slot,
    Spec,
    isGiant,
    planetTotal,
    slotName,
    wantedKeys,
} from "./model"
import {
    PLANET_PAD,
    SMALL_PAD,
    planetImage,
    starImage,
    starPad,
} from "./sprites"

interface Orbit {
    slot: Slot | null
    /** Stands for a giant that a wanted moon needs. */
    implied: boolean
    moons: Slot[]
    x: number
}

const Sprite: Component<{ href: string; r: number; pad: number }> = (p) => (
    <image
        href={p.href}
        x={-p.r * p.pad}
        y={-p.r * p.pad}
        width={2 * p.r * p.pad}
        height={2 * p.r * p.pad}
    />
)

/** Up to three stars, one behind another, when any of them will do. */
export const StarPicture: Component<{
    stars: StarKind[]
    r: number
    large?: boolean
}> = (props) => {
    const shown = () => props.stars.slice(0, 3)
    return (
        <Show
            when={props.stars.length}
            fallback={
                <>
                    <circle r={props.r} class="dr-any" />
                    <text class="dr-q" dy="0.35em" font-size={`${props.r}`}>
                        ?
                    </text>
                </>
            }
        >
            <For each={shown().toReversed()}>
                {(kind, i) => {
                    const k = () => shown().length - 1 - i()
                    const r = () =>
                        props.r * starInfo(kind).size * (k() ? 0.62 : 1)
                    return (
                        <g
                            transform={`translate(${k() * props.r * 0.5} ${k() * props.r * 0.95})`}
                        >
                            <Sprite
                                href={starImage(kind, !props.large)}
                                r={r()}
                                pad={props.large ? starPad(kind) : SMALL_PAD}
                            />
                        </g>
                    )
                }}
            </For>
        </Show>
    )
}

export const PlanetPicture: Component<{ kinds: string[]; r: number }> = (
    props,
) => {
    const shown = () => props.kinds.slice(0, 3)
    return (
        <Show
            when={props.kinds.length}
            fallback={
                <>
                    <circle r={props.r} class="dr-any" />
                    <text
                        class="dr-q"
                        dy="0.35em"
                        font-size={`${props.r * 1.1}`}
                    >
                        ?
                    </text>
                </>
            }
        >
            <For each={shown().toReversed()}>
                {(name, i) => {
                    const k = () => shown().length - 1 - i()
                    return (
                        <g
                            transform={`translate(${k() * props.r * 0.75} ${k() * -props.r * 0.3})`}
                        >
                            <Sprite
                                href={planetImage(kindOf(name).themes[0]!)}
                                r={props.r * (k() ? 0.8 : 1)}
                                pad={PLANET_PAD}
                            />
                        </g>
                    )
                }}
            </For>
        </Show>
    )
}

export const SystemDrawing: Component<{
    card: Card
    spec: Spec
    width: number
    height: number
    large?: boolean
    selected?: number | null
    onPick?: (id: number) => void
    onAdd?: () => void
    /** Why there cannot be another planet, or null. */
    whyNotAdd?: string | null
}> = (props) => {
    // sx: middle of the star, lead: from there to the first orbit.
    const size = createMemo(() => {
        if (!props.large)
            return {
                star: 11,
                planet: 7,
                giant: 11,
                moon: 5,
                sx: 20,
                gap: 7,
                lead: 34,
            }
        const k = Math.min(1, props.width / 900)
        return {
            star: 46 * k,
            planet: 24 * k,
            giant: 40 * k,
            moon: 17 * k,
            sx: 104 * k,
            gap: 24 * k,
            lead: 134 * k,
        }
    })
    const y = () => props.height * (props.large ? 0.46 : 0.5)

    const orbits = createMemo<Orbit[]>(() => {
        const { slots } = props.spec
        const planets = planetTotal(props.card, props.spec)
        const list: Orbit[] = slots
            .filter((s) => !s.moon)
            .map((s) => ({ slot: s, implied: false, moons: [], x: 0 }))
        const moons = slots.filter((s) => s.moon)
        if (moons.length) {
            let host = list.find((o) => o.slot && isGiant(o.slot))
            if (!host) {
                host = { slot: null, implied: true, moons: [], x: 0 }
                list.push(host)
            }
            host.moons = moons
        }
        const known = list.length + moons.length
        for (let i = known; i < planets; i++)
            list.push({ slot: null, implied: false, moons: [], x: 0 })
        const first = size().sx + size().lead
        const room = props.width - first - (props.large ? 150 : 14)
        const step = Math.min(
            room / Math.max(list.length - 1, 1),
            props.large ? 180 : 42,
        )
        return list.map((o, i) => ({ ...o, x: first + step * i }))
    })
    const addX = () => {
        const last = orbits().at(-1)
        return Math.min(
            props.width - 62,
            last ? last.x + 140 : size().sx + size().lead + 20,
        )
    }
    const orbitPath = (x: number) => {
        const R = Math.max(1, x - size().sx)
        const reach = props.height * (props.large ? 0.4 : 0.46)
        const a = Math.asin(Math.min(1, reach / R))
        const ex = size().sx + R * Math.cos(a)
        const dy = R * Math.sin(a)
        return `M${ex} ${y() - dy}A${R} ${R} 0 0 1 ${ex} ${y() + dy}`
    }
    const radius = (s: Slot | null, implied = false) =>
        implied || (s && isGiant(s)) ? size().giant : size().planet
    const pick = (s: Slot) => (e: Event) => {
        e.stopPropagation()
        props.onPick?.(s.id)
    }
    const add = (e: Event) => {
        e.stopPropagation()
        if (!props.whyNotAdd) props.onAdd?.()
    }
    const button = (label: string, act: (e: Event) => void) =>
        props.large
            ? {
                  role: "button" as const,
                  tabindex: 0,
                  "aria-label": label,
                  onClick: act,
                  onKeyDown: (e: KeyboardEvent) => {
                      if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          act(e)
                      }
                  },
              }
            : {}

    const Label: Component<{ slot: Slot; r: number }> = (p) => {
        const icons = () => wantedKeys(p.slot.wanted)
        const shown = () => icons().slice(0, 5)
        const notes = () =>
            [p.slot.tidal && "tidally locked"].filter(Boolean).join(", ")
        return (
            <g transform={`translate(0 ${p.r + 23})`}>
                <For
                    each={
                        p.slot.kinds.length > 2
                            ? [
                                  p.slot.kinds[0]!,
                                  `or ${p.slot.kinds.length - 1} others`,
                              ]
                            : p.slot.kinds.length === 2
                              ? [p.slot.kinds[0]!, `or ${p.slot.kinds[1]}`]
                              : [slotName(p.slot)]
                    }
                >
                    {(line, i) => (
                        <text class="dr-name" y={i() * 16}>
                            {line}
                        </text>
                    )}
                </For>
                <g
                    transform={`translate(0 ${p.slot.kinds.length > 1 ? 16 : 0})`}
                >
                    <Show when={notes()}>
                        <text class="dr-note" y="16">
                            {notes()}
                        </text>
                    </Show>
                    <g transform={`translate(0 ${notes() ? 24 : 9})`}>
                        <For each={shown()}>
                            {(key, i) => (
                                <image
                                    href={resourceInfo(key).icon}
                                    width="22"
                                    height="22"
                                    x={(i() - shown().length / 2) * 24 + 1}
                                />
                            )}
                        </For>
                        <Show when={icons().length > 5}>
                            <text
                                class="dr-note"
                                x={shown().length * 12 + 12}
                                y="16"
                            >
                                +{icons().length - 5}
                            </text>
                        </Show>
                    </g>
                </g>
            </g>
        )
    }

    return (
        <svg
            class="dr"
            classList={{ large: props.large }}
            width={props.width}
            height={props.height}
            viewBox={`0 0 ${props.width} ${props.height}`}
            aria-hidden={props.large ? undefined : "true"}
        >
            <path
                class="dr-axis"
                d={`M${size().sx} ${y()}H${props.large ? addX() : props.width}`}
            />
            <For each={orbits()}>
                {(o) => <path class="dr-orbit" d={orbitPath(o.x)} />}
            </For>
            <g class="dr-star" transform={`translate(${size().sx} ${y()})`}>
                <StarPicture
                    stars={props.card.start ? ["G"] : props.spec.stars}
                    r={size().star}
                    large={props.large}
                />
            </g>
            <For each={orbits()}>
                {(o) => {
                    // Read each time: the planet may turn into a giant.
                    const r = () => radius(o.slot, o.implied)
                    const ring = () => r() + size().gap
                    return (
                        <g transform={`translate(${o.x} ${y()})`}>
                            <Show when={o.moons.length}>
                                <circle class="dr-orbit" r={ring()} />
                            </Show>
                            <Show
                                when={o.slot}
                                fallback={
                                    <g
                                        class="dr-ghost"
                                        {...button("Describe this planet", add)}
                                    >
                                        <circle r={r() + 4} class="dr-hit" />
                                        <circle r={r()} class="dr-any" />
                                        <Show when={props.large}>
                                            <text
                                                class="dr-note"
                                                y={ring() + 22}
                                            >
                                                {o.implied
                                                    ? "any giant"
                                                    : "any planet"}
                                            </text>
                                        </Show>
                                    </g>
                                }
                            >
                                {(s) => (
                                    <g
                                        class="dr-planet"
                                        classList={{
                                            on: props.selected === s().id,
                                        }}
                                        {...button(slotName(s()), pick(s()))}
                                    >
                                        <circle r={r() + 8} class="dr-hit" />
                                        <Show when={props.large}>
                                            <circle
                                                r={r() + 7}
                                                class="dr-ring"
                                            />
                                        </Show>
                                        <PlanetPicture
                                            kinds={s().kinds}
                                            r={r()}
                                        />
                                        <Show when={props.large}>
                                            <Label
                                                slot={s()}
                                                r={
                                                    o.moons.length
                                                        ? ring() + 6
                                                        : r()
                                                }
                                            />
                                        </Show>
                                    </g>
                                )}
                            </Show>
                            <For each={o.moons}>
                                {(m, j) => {
                                    const a = () =>
                                        ((-50 - j() * 62) * Math.PI) / 180
                                    return (
                                        <g
                                            class="dr-planet"
                                            classList={{
                                                on: props.selected === m.id,
                                            }}
                                            transform={`translate(${Math.cos(a()) * ring()} ${Math.sin(a()) * ring()})`}
                                            {...button(slotName(m), pick(m))}
                                        >
                                            <circle
                                                r={size().moon + 5}
                                                class="dr-hit"
                                            />
                                            <Show when={props.large}>
                                                <circle
                                                    r={size().moon + 5}
                                                    class="dr-ring"
                                                />
                                            </Show>
                                            <PlanetPicture
                                                kinds={m.kinds}
                                                r={size().moon}
                                            />
                                            <Show when={props.large && !j()}>
                                                <text
                                                    class="dr-name side"
                                                    x={size().moon + 10}
                                                    y="1"
                                                >
                                                    {slotName(m)}
                                                </text>
                                                <For
                                                    each={wantedKeys(
                                                        m.wanted,
                                                    ).slice(0, 4)}
                                                >
                                                    {(key, i) => (
                                                        <image
                                                            href={
                                                                resourceInfo(
                                                                    key,
                                                                ).icon
                                                            }
                                                            width="20"
                                                            height="20"
                                                            x={
                                                                size().moon +
                                                                9 +
                                                                i() * 22
                                                            }
                                                            y="6"
                                                        />
                                                    )}
                                                </For>
                                            </Show>
                                        </g>
                                    )
                                }}
                            </For>
                        </g>
                    )
                }}
            </For>
            <Show when={props.large}>
                <g
                    class="dr-add"
                    aria-disabled={props.whyNotAdd ? "true" : undefined}
                    data-why={props.whyNotAdd ?? undefined}
                    data-tip={props.whyNotAdd ? "Add planet" : undefined}
                    transform={`translate(${addX()} ${y()})`}
                    {...button("Add a planet", add)}
                >
                    <circle r="26" />
                    <path d="M-8 0H8M0 -8V8" />
                    <text class="dr-name" y="46">
                        Add planet
                    </text>
                </g>
            </Show>
        </svg>
    )
}
