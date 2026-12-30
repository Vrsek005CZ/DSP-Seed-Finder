// A system card as a picture: the star on the left, wanted planets on orbits
// and the moons of each giant in a column below it.
// Planets that are only counted ("at least 4") show as faint outlines.
import { Component, For, Show, createMemo } from "solid-js"
import { KindId, StarKind, kindOf, resourceInfo, starInfo } from "./game"
import { t } from "./lang"
import {
    Card,
    Slot,
    Spec,
    isGiant,
    moonsOf,
    nameOn,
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

/** Height of the large drawing, unless moons need more. */
const LARGE_HEIGHT = 264

let pen: CanvasRenderingContext2D | undefined
let family = ""
/** Width of a text in the font of the page; languages differ a lot. */
export function textWidth(text: string, size = 14): number {
    pen ??= document.createElement("canvas").getContext("2d")!
    family ||= getComputedStyle(document.body).fontFamily
    pen.font = `${size}px ${family}`
    return pen.measureText(text).width
}
/** The text cut to fit; the whole one is in the list next to the drawing. */
function fitted(text: string, room: number, size = 14): string {
    if (textWidth(text, size) <= room) return text
    const cut = (n: number) => `${text.slice(0, n).trimEnd()}…`
    let n = text.length - 1
    while (n > 2 && textWidth(cut(n), size) > room) n--
    return cut(n)
}

interface Orbit {
    slot: Slot | null
    moons: Slot[]
    x: number
}

export const Sprite: Component<{ href: string; r: number; pad: number }> = (
    p,
) => (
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

export const PlanetPicture: Component<{ kinds: KindId[]; r: number }> = (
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
                {(kind, i) => {
                    const k = () => shown().length - 1 - i()
                    return (
                        <g
                            transform={`translate(${k() * props.r * 0.75} ${k() * -props.r * 0.3})`}
                        >
                            <Sprite
                                href={planetImage(kindOf(kind).themes[0]!)}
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
    /** Only for the small drawing; the large one is as tall as it needs. */
    height?: number
    large?: boolean
    selected?: number | null
    onPick?: (id: number) => void
    onAdd?: () => void
    /** Why there cannot be another planet, or null. */
    whyNotAdd?: string | null
    onAddMoon?: (giant: number) => void
    whyNotAddMoon?: (giant: number) => string | null
}> = (props) => {
    // sx: middle of the star, lead: from there to the first orbit.
    const size = createMemo(() => {
        if (!props.large)
            return {
                star: 11,
                planet: 7,
                giant: 11,
                moon: 4,
                pitch: 10,
                sx: 20,
                lead: 34,
            }
        const k = Math.min(1, props.width / 900)
        return {
            star: 46 * k,
            planet: 24 * k,
            giant: 40 * k,
            moon: Math.max(13, 16 * k),
            /** From one moon to the next. */
            pitch: Math.max(36, 42 * k),
            sx: 104 * k,
            lead: 134 * k,
        }
    })
    const y = () => (props.large ? LARGE_HEIGHT * 0.46 : props.height! / 2)
    /** Middle of a moon in the column, measured from its giant. */
    const moonY = (i: number) => size().giant + size().pitch * (i + 0.75)
    const height = () => {
        if (!props.large) return props.height!
        const most = Math.max(...orbits().map((o) => o.moons.length), 0)
        return Math.max(LARGE_HEIGHT, y() + moonY(most) + 24)
    }

    /** Middle of the button for a planet: from the right edge and from the last
     *  planet, so that its label fits. */
    const addRoom = createMemo(() => {
        const label = textWidth(t().planet.add) / 2
        const last = textWidth(t().planet.unknown, 12) / 2
        return {
            edge: Math.max(62, label + 8),
            gap: Math.max(88, label + last + 10),
        }
    })

    const orbits = createMemo<Orbit[]>(() => {
        const { slots } = props.spec
        const planets = planetTotal(props.card, props.spec)
        const list: Orbit[] = slots
            .filter((s) => s.around === null)
            .map((s) => ({ slot: s, moons: moonsOf(props.spec, s.id), x: 0 }))
        for (let i = slots.length; i < planets; i++)
            list.push({ slot: null, moons: [], x: 0 })
        const first = size().sx + size().lead
        const room =
            props.width -
            first -
            (props.large ? addRoom().edge + addRoom().gap : 14)
        const step = Math.min(
            room / Math.max(list.length - 1, 1),
            props.large ? 180 : 42,
        )
        return list.map((o, i) => ({ ...o, x: first + step * i }))
    })
    const addX = () => {
        const last = orbits().at(-1)
        return Math.min(
            props.width - addRoom().edge,
            last ? last.x + 140 : size().sx + size().lead + 20,
        )
    }
    const orbitPath = (x: number, half: boolean) => {
        const R = Math.max(1, x - size().sx)
        const reach = props.large ? LARGE_HEIGHT * 0.4 : props.height! * 0.46
        const a = Math.asin(Math.min(1, reach / R))
        const ex = size().sx + R * Math.cos(a)
        const dy = R * Math.sin(a)
        // Below a giant is the column of its moons.
        const end = half ? `${x} ${y()}` : `${ex} ${y() + dy}`
        return `M${ex} ${y() - dy}A${R} ${R} 0 0 1 ${end}`
    }
    const radius = (s: Slot | null) =>
        s && isGiant(s) ? size().giant : size().planet
    const pick = (s: Slot) => (e: Event) => {
        e.stopPropagation()
        props.onPick?.(s.id)
    }
    const add = (e: Event) => {
        e.stopPropagation()
        if (!props.whyNotAdd) props.onAdd?.()
    }
    const addMoon = (giant: Slot) => (e: Event) => {
        e.stopPropagation()
        if (!props.whyNotAddMoon?.(giant.id)) props.onAddMoon?.(giant.id)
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

    const Icons: Component<{ slot: Slot; most: number; size: number }> = (
        p,
    ) => {
        const keys = () => wantedKeys(p.slot.wanted)
        const shown = () => keys().slice(0, p.most)
        return (
            <>
                <For each={shown()}>
                    {(key, i) => (
                        <image
                            href={resourceInfo(key).icon}
                            width={p.size}
                            height={p.size}
                            x={i() * (p.size + 2)}
                        />
                    )}
                </For>
                <Show when={keys().length > p.most}>
                    <text
                        class="dr-note side"
                        x={shown().length * (p.size + 2) + 4}
                        y={p.size * 0.72}
                    >
                        +{keys().length - p.most}
                    </text>
                </Show>
            </>
        )
    }
    const iconsWidth = (s: Slot) =>
        Math.min(5, wantedKeys(s.wanted).length) * 24

    const namesOf = (s: Slot) =>
        isGiant(s) || s.kinds.length < 2
            ? [nameOn(props.spec, s)]
            : t().planet.lines(s.kinds)
    /** Where the names above the planets are and how wide they would be. */
    const names = createMemo(() => [
        ...orbits().map((o) => ({
            x: o.x,
            width: o.slot
                ? Math.max(
                      ...namesOf(o.slot).map((n) => textWidth(n)),
                      o.slot.tidal ? textWidth(t().card.locked, 12) : 0,
                  )
                : textWidth(t().planet.unknown, 12),
        })),
        { x: addX(), width: textWidth(t().planet.add) },
    ])
    /** Room for a name: it may use what its neighbours leave free. */
    const nameRoom = (x: number) => {
        const i = names().findIndex((n) => n.x === x)
        const side = (j: number) => {
            const other = names()[j]
            if (!other) return Infinity
            const d = Math.abs(other.x - x)
            return Math.max(d, 2 * d - other.width) - 8
        }
        return Math.min(side(i - 1), side(i + 1))
    }

    /** Above the planet: the room below belongs to moons. */
    const Label: Component<{ slot: Slot; r: number; x: number }> = (p) => {
        const lines = () => {
            const room = nameRoom(p.x)
            const all = namesOf(p.slot).map((n) => fitted(n, room))
            return p.slot.tidal
                ? [...all, fitted(t().card.locked, room, 12)]
                : all
        }
        const top = () => -16 * (lines().length - 1)
        return (
            <g transform={`translate(0 ${-p.r - 13})`}>
                <For each={lines()}>
                    {(line, i) => (
                        <text
                            class={
                                p.slot.tidal && i() === lines().length - 1
                                    ? "dr-note"
                                    : "dr-name"
                            }
                            y={top() + i() * 16}
                        >
                            {line}
                        </text>
                    )}
                </For>
                <g
                    transform={`translate(${1 - iconsWidth(p.slot) / 2} ${top() - 36})`}
                >
                    <Icons slot={p.slot} most={5} size={22} />
                </g>
            </g>
        )
    }

    /** Space for the name of a moon: up to the next column of moons. */
    const roomAt = (x: number) => {
        const next = orbits().find(
            (o) => o.x > x + 1 && o.slot && isGiant(o.slot),
        )
        return (next?.x ?? props.width) - x - 2 * size().moon - 22
    }
    /** Where the name of a moon starts: behind all of its pictures. */
    const nameX = (s: Slot) =>
        size().moon + 13 + 7 * Math.min(2, Math.max(0, s.kinds.length - 1))
    const moonName = (s: Slot, room: number) => {
        const more = s.kinds.length > 1 ? ` +${s.kinds.length - 1}` : ""
        const first = s.kinds[0]
        const name = first ? t().kinds[first] : slotName(s)
        return fitted(name, room - textWidth(more)) + more
    }
    const Moon: Component<{
        slot: Slot
        x: number
        y: number
        room: number
    }> = (p) => (
        <g
            class="dr-planet"
            classList={{ on: props.selected === p.slot.id }}
            transform={`translate(${p.x} ${p.y})`}
            {...button(slotName(p.slot), pick(p.slot))}
        >
            <circle r={size().moon + 5} class="dr-hit" />
            <Show when={props.large}>
                <circle r={size().moon + 5} class="dr-ring" />
            </Show>
            <PlanetPicture kinds={p.slot.kinds} r={size().moon} />
            <Show when={props.large}>
                <g transform={`translate(${nameX(p.slot)} 0)`}>
                    <text
                        class="dr-name side"
                        y={wantedKeys(p.slot.wanted).length ? -3 : 5}
                    >
                        {moonName(
                            p.slot,
                            p.room + size().moon + 13 - nameX(p.slot),
                        )}
                    </text>
                    <g transform="translate(-2 2)">
                        <Icons
                            slot={p.slot}
                            most={Math.max(
                                1,
                                Math.min(5, Math.floor(p.room / 20) - 1),
                            )}
                            size={18}
                        />
                    </g>
                </g>
            </Show>
        </g>
    )

    /** The moons of a giant and, in the large drawing, a button for more. */
    const Moons: Component<{ giant: Slot; moons: Slot[]; x: number }> = (p) => {
        const why = () => props.whyNotAddMoon?.(p.giant.id)
        return (
            <Show
                when={props.large}
                fallback={
                    <For each={p.moons}>
                        {(m, i) => (
                            <Moon
                                slot={m}
                                x={
                                    (i() - (p.moons.length - 1) / 2) *
                                    size().pitch
                                }
                                y={size().giant + size().moon + 3}
                                room={0}
                            />
                        )}
                    </For>
                }
            >
                <path
                    class="dr-axis"
                    d={`M0 ${size().giant}V${moonY(p.moons.length) - 11}`}
                />
                <For each={p.moons}>
                    {(m, i) => (
                        <Moon
                            slot={m}
                            x={0}
                            y={moonY(i())}
                            room={roomAt(p.x)}
                        />
                    )}
                </For>
                <g
                    class="dr-add"
                    aria-disabled={why() ? "true" : undefined}
                    data-why={why() ?? undefined}
                    data-tip={why() ? t().planet.addMoon : undefined}
                    transform={`translate(0 ${moonY(p.moons.length)})`}
                    {...button(
                        t().planet.addMoonLabel(nameOn(props.spec, p.giant)),
                        addMoon(p.giant),
                    )}
                >
                    <rect
                        class="dr-hit"
                        x="-16"
                        y="-16"
                        width={39 + textWidth(t().planet.addMoon)}
                        height="32"
                    />
                    <circle r="11" />
                    <path d="M-4.5 0H4.5M0 -4.5V4.5" />
                    <text class="dr-name side" x="19" y="5">
                        {t().planet.addMoon}
                    </text>
                </g>
            </Show>
        )
    }

    return (
        <svg
            class="dr"
            classList={{ large: props.large }}
            width={props.width}
            height={height()}
            viewBox={`0 0 ${props.width} ${height()}`}
            aria-hidden={props.large ? undefined : "true"}
        >
            <path
                class="dr-axis"
                d={`M${size().sx} ${y()}H${props.large ? addX() : props.width}`}
            />
            <For each={orbits()}>
                {(o) => (
                    <path
                        class="dr-orbit"
                        d={orbitPath(o.x, !!o.slot && isGiant(o.slot))}
                    />
                )}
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
                    const r = () => radius(o.slot)
                    return (
                        <g transform={`translate(${o.x} ${y()})`}>
                            <Show
                                when={o.slot}
                                fallback={
                                    <g
                                        class="dr-ghost"
                                        {...button(t().planet.describe, add)}
                                    >
                                        <circle r={r() + 4} class="dr-hit" />
                                        <circle r={r()} class="dr-any" />
                                        <Show when={props.large}>
                                            <text class="dr-note" y={-r() - 13}>
                                                {fitted(
                                                    t().planet.unknown,
                                                    nameRoom(o.x),
                                                    12,
                                                )}
                                            </text>
                                        </Show>
                                    </g>
                                }
                            >
                                {(s) => (
                                    <>
                                        <Show when={isGiant(s())}>
                                            <Moons
                                                giant={s()}
                                                moons={o.moons}
                                                x={o.x}
                                            />
                                        </Show>
                                        <g
                                            class="dr-planet"
                                            classList={{
                                                on: props.selected === s().id,
                                            }}
                                            {...button(
                                                nameOn(props.spec, s()),
                                                pick(s()),
                                            )}
                                        >
                                            <circle
                                                r={r() + 8}
                                                class="dr-hit"
                                            />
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
                                                    r={r()}
                                                    x={o.x}
                                                />
                                            </Show>
                                        </g>
                                    </>
                                )}
                            </Show>
                        </g>
                    )
                }}
            </For>
            <Show when={props.large}>
                <g
                    class="dr-add"
                    aria-disabled={props.whyNotAdd ? "true" : undefined}
                    data-why={props.whyNotAdd ?? undefined}
                    data-tip={props.whyNotAdd ? t().planet.add : undefined}
                    transform={`translate(${addX()} ${y()})`}
                    {...button(t().planet.addLabel, add)}
                >
                    <circle r="26" />
                    <path d="M-8 0H8M0 -8V8" />
                    <text class="dr-name" y="-37">
                        {t().planet.add}
                    </text>
                </g>
            </Show>
        </svg>
    )
}
