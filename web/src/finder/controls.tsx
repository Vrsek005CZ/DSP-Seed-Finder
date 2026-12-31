// Small controls shared by the card editor and the planet panel.
import {
    Component,
    For,
    JSX,
    Show,
    createEffect,
    createMemo,
    createSignal,
    onCleanup,
    onMount,
    splitProps,
} from "solid-js"
import {
    KindId,
    PLANET_GROUPS,
    RESOURCES,
    ResourceInfo,
    ResourceKey,
    resourceInfo,
} from "./game"
import { t } from "./lang"
import {
    FAR,
    Given,
    NEAR,
    Wanted,
    countsVeins,
    formatAmount,
    parseAmount,
    toggleWanted,
    wantedKeys,
} from "./model"
import { PlanetPicture } from "./SystemDrawing"

export const Head: Component<{ title: string; children?: JSX.Element }> = (
    props,
) => (
    <div class="fx-head">
        <h2>{props.title}</h2>
        <div class="fx-note">{props.children}</div>
    </div>
)

/** A text with an element in it: the text is made with a mark, then the
 *  element goes where the mark ended up. */
export const Around: Component<{
    text: (inside: string) => string
    children: JSX.Element
}> = (props) => {
    const parts = () => props.text("\0").split("\0")
    return (
        <>
            {parts()[0]}
            {props.children}
            {parts()[1]}
        </>
    )
}

/**
 * A button that can be locked. It stays reachable, so that hovering over it or
 * focusing it can say why (see Tip.tsx).
 */
export const Btn: Component<
    Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
        /** Why it cannot be chosen; null = it can. */
        why?: string | null
        /** Chosen already: it can always be taken back. */
        on?: boolean
        /** Heading of the explanation. */
        name?: string
        /** Shown on hover when nothing is wrong. */
        tip?: string
        onClick: () => void
    }
> = (props) => {
    const [own, rest] = splitProps(props, [
        "why",
        "on",
        "name",
        "tip",
        "onClick",
    ])
    const why = createMemo(() => own.why ?? undefined)
    const locked = () => why() !== undefined && !own.on
    return (
        <button
            type="button"
            {...rest}
            aria-pressed={rest.role ? undefined : own.on}
            aria-disabled={locked() ? "true" : undefined}
            data-why={why()}
            data-tip={why() ? (own.name ?? own.tip) : own.tip}
            onClick={() => !locked() && own.onClick()}
        />
    )
}

export const Check: Component<{
    text: string
    on: boolean
    set: (on: boolean) => void
}> = (props) => (
    <label class="gx-check">
        <input
            type="checkbox"
            checked={props.on}
            onChange={(e) => props.set(e.currentTarget.checked)}
        />
        {props.text}
    </label>
)

/** Pictures of all planet types. */
export const KindPicker: Component<{
    on: (kind: KindId) => boolean
    /** Why it cannot be chosen, or null. */
    why?: (kind: KindId) => string | null
    onToggle: (kind: KindId) => void
    /** Something more next to every type. */
    extra?: (kind: KindId) => JSX.Element
}> = (props) => (
    <div class="pk">
        <For each={PLANET_GROUPS}>
            {(g) => (
                <>
                    <h3>{t().kindGroups[g.group]}</h3>
                    <div class="pk-g">
                        <For each={g.kinds}>
                            {(k) => (
                                <div class="pk-i">
                                    <Btn
                                        classList={{ on: props.on(k.id) }}
                                        on={props.on(k.id)}
                                        name={t().kinds[k.id]}
                                        why={props.why?.(k.id)}
                                        onClick={() => props.onToggle(k.id)}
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
                                    {props.extra?.(k.id)}
                                </div>
                            )}
                        </For>
                    </div>
                </>
            )}
        </For>
    </div>
)

/** Least amount of a resource; empty = any amount. */
export const AmountInput: Component<{
    resource: ResourceInfo
    value: number
    /** The planets on the card already have this much. */
    given?: number
    onChange: (n: number) => void
}> = (props) => {
    const shown = () =>
        props.value > (props.given ?? 0)
            ? formatAmount(props.value, props.resource.unit)
            : ""
    const [bad, setBad] = createSignal(false)
    const commit = (el: HTMLInputElement) => {
        const n = el.value.trim() ? parseAmount(el.value) : 0
        setBad(n === null)
        if (n === null) return
        props.onChange(n)
        el.value = shown()
    }
    return (
        <input
            class="fx-amount num"
            classList={{ bad: bad(), given: !!props.given }}
            value={shown()}
            placeholder={
                props.given
                    ? `≥ ${formatAmount(props.given, props.resource.unit)}`
                    : t().amount.any
            }
            title={
                props.resource.unit === "/s"
                    ? t().amount.hintPerSecond
                    : countsVeins()
                      ? t().amount.hintVeins
                      : t().amount.hint
            }
            aria-label={t().amount.label(props.resource.key)}
            aria-invalid={bad()}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => commit(e.currentTarget)}
            onKeyDown={(e) =>
                e.key === "Enter" && !e.isComposing && e.currentTarget.blur()
            }
        />
    )
}

const GROUPS = ["common", "rare", "gas", "ocean"] as const

export const ResourcePicker: Component<{
    wanted: Wanted
    /** Why the resource cannot occur here, or null. */
    why: (key: ResourceKey) => string | null
    /** What the planets on the card bring to the system. */
    given?: (key: ResourceKey) => (Given & { from: string }) | null
    compact?: boolean
    /** They are only chosen; amounts do not matter. */
    noAmounts?: boolean
    edit?: (fn: (w: Wanted) => void) => void
    /** Instead of `edit`. */
    onToggle?: (key: ResourceKey) => void
    /** Something more next to every resource. */
    extra?: (key: ResourceKey) => JSX.Element
}> = (props) => {
    const given = (key: ResourceKey) => props.given?.(key) ?? null
    const on = (key: ResourceKey) =>
        props.wanted[key] !== undefined || given(key) !== null
    const setAmount = (key: ResourceKey, n: number) =>
        props.edit?.((w) => {
            const have = given(key)
            // Not more than the planets have: nothing to ask for.
            if (have && n <= have.least) delete w[key]
            else w[key] = n
        })
    const click = (key: ResourceKey) => {
        // It stays on for the planets; only an amount of its own can go.
        if (given(key) && props.wanted[key] === undefined) return
        props.onToggle?.(key)
        props.edit?.((w) => toggleWanted(w, key))
    }
    return (
        <div class="rp" classList={{ compact: props.compact }}>
            <For each={GROUPS}>
                {(group) => (
                    <div class={`rp-group ${group}`}>
                        <h3>{t().resourceGroups[group]}</h3>
                        <div class="rp-items">
                            <For
                                each={RESOURCES.filter(
                                    (r) => r.group === group,
                                )}
                            >
                                {(r) => (
                                    <div
                                        class="rp-item"
                                        classList={{ on: on(r.key) }}
                                    >
                                        <Btn
                                            on={on(r.key)}
                                            why={props.why(r.key)}
                                            name={t().resources[r.key]}
                                            tip={
                                                props.compact
                                                    ? t().resources[r.key]
                                                    : given(r.key)?.from
                                            }
                                            aria-label={t().resources[r.key]}
                                            onClick={() => click(r.key)}
                                        >
                                            <img src={r.icon} alt="" />
                                            <span>{t().resources[r.key]}</span>
                                        </Btn>
                                        {props.extra?.(r.key)}
                                        <Show
                                            when={
                                                !props.compact &&
                                                on(r.key) &&
                                                r.unit
                                            }
                                        >
                                            <AmountInput
                                                resource={r}
                                                value={props.wanted[r.key] ?? 0}
                                                given={given(r.key)?.least}
                                                onChange={(n) =>
                                                    setAmount(r.key, n)
                                                }
                                            />
                                        </Show>
                                    </div>
                                )}
                            </For>
                        </div>
                    </div>
                )}
            </For>
            <Show
                when={
                    props.compact &&
                    !props.noAmounts &&
                    wantedKeys(props.wanted).length
                }
            >
                <ul class="rp-list">
                    <For each={wantedKeys(props.wanted)}>
                        {(key) => {
                            const r = resourceInfo(key)
                            return (
                                <li>
                                    <img src={r.icon} alt="" />
                                    <span>{t().resources[key]}</span>
                                    <Show when={r.unit}>
                                        <AmountInput
                                            resource={r}
                                            value={props.wanted[key]!}
                                            onChange={(n) => setAmount(key, n)}
                                        />
                                    </Show>
                                    <button
                                        type="button"
                                        class="fx-x"
                                        aria-label={t().card.removeNamed(
                                            t().resources[key],
                                        )}
                                        onClick={() =>
                                            props.edit?.((w) =>
                                                toggleWanted(w, key),
                                            )
                                        }
                                    />
                                </li>
                            )
                        }}
                    </For>
                </ul>
            </Show>
        </div>
    )
}

/** Number with minus and plus; `none` is the text when it is not set. */
export const Stepper: Component<{
    label: string
    value: number
    min: number
    max: number
    step?: number
    prefix?: string
    unit?: string
    none?: string
    /** Why it cannot be set to this number, or null. */
    why?: (n: number) => string | null
    /** Said when the highest number is reached. */
    top: string
    onChange: (n: number) => void
}> = (props) => {
    const step = () => props.step ?? 1
    const by = (n: number) =>
        +Math.min(props.max, Math.max(props.min, props.value + n)).toFixed(2)
    const unset = () => props.none !== undefined && props.value <= props.min
    return (
        <div class="st" classList={{ on: !unset() }}>
            <span class="st-k">{props.label}</span>
            <Btn
                aria-label={t().more.less(props.label)}
                name={props.label}
                why={
                    props.value > props.min
                        ? null
                        : props.none
                          ? t().more.notLimited
                          : t().more.notBelow(props.min)
                }
                onClick={() => props.onChange(by(-step()))}
            >
                −
            </Btn>
            <output class="num">
                {unset()
                    ? props.none
                    : `${props.prefix ?? ""}${props.value}${props.unit ?? ""}`}
            </output>
            <Btn
                aria-label={t().more.greater(props.label)}
                name={props.label}
                why={
                    props.value >= props.max
                        ? props.top
                        : props.why?.(by(step()))
                }
                onClick={() => props.onChange(by(step()))}
            >
                +
            </Btn>
        </div>
    )
}

/** Distance from something on a ruler in light years, with two handles. */
export const DistanceRuler: Component<{
    /** Another system; missing = the start. */
    from?: string
    min: number
    max: number | null
    onChange: (min: number, max: number | null) => void
}> = (props) => {
    let track!: HTMLDivElement
    // The near half of the ruler gets more room: that is where choices matter.
    const toX = (ly: number) => Math.pow(ly / FAR, 0.7) * 100
    const toLy = (x: number) =>
        Math.round(Math.pow(Math.min(1, Math.max(0, x)), 1 / 0.7) * FAR)
    const hi = () => props.max ?? FAR
    const setLo = (n: number) =>
        props.onChange(Math.max(0, Math.min(n, hi() - 1)), props.max)
    const setHi = (n: number) =>
        props.onChange(
            props.min,
            n >= FAR ? null : Math.max(n, props.min + 1, NEAR),
        )
    const at = (e: PointerEvent) => {
        const b = track.getBoundingClientRect()
        return toLy((e.clientX - b.left) / b.width)
    }
    let moving: "lo" | "hi" | null = null
    const down = (e: PointerEvent) => {
        if (e.button) return
        // A click sets the far limit; the near one moves only by its knob.
        const b = track.getBoundingClientRect()
        const px = e.clientX - b.left
        const lo = (toX(props.min) / 100) * b.width
        const far = (toX(hi()) / 100) * b.width
        const onLo = Math.abs(px - lo) < 12 && Math.abs(px - far) > 12
        moving = onLo || px < lo ? "lo" : "hi"
        track.setPointerCapture(e.pointerId)
        if (!onLo) move(e)
    }
    const move = (e: PointerEvent) => {
        if (!moving) return
        if (moving === "lo") setLo(at(e))
        else setHi(at(e))
    }
    const keys =
        (value: () => number, set: (n: number) => void) =>
        (e: KeyboardEvent) => {
            const by = {
                ArrowLeft: -1,
                ArrowDown: -1,
                ArrowRight: 1,
                ArrowUp: 1,
                PageDown: -5,
                PageUp: 5,
            }[e.key]
            if (!by) return
            e.preventDefault()
            set(value() + by)
        }
    return (
        <div
            class="rl"
            classList={{ home: props.from === undefined }}
            ref={track}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={() => (moving = null)}
            onPointerCancel={() => (moving = null)}
        >
            <div class="rl-line" />
            <div
                class="rl-span"
                style={{
                    left: `${toX(props.min)}%`,
                    right: `${100 - toX(hi())}%`,
                }}
            />
            <For each={[0, 2, 5, 10, 15, 20, 30, 40, FAR]}>
                {(n) => (
                    <div class="rl-tick" style={{ left: `${toX(n)}%` }}>
                        <span class="num">
                            {n === 0 && props.from === undefined
                                ? t().ruler.start
                                : n === FAR
                                  ? t().ruler.any
                                  : n}
                        </span>
                    </div>
                )}
            </For>
            <div
                class="rl-knob lo"
                classList={{ off: !props.min }}
                style={{ left: `${toX(props.min)}%` }}
                role="slider"
                tabindex="0"
                aria-label={t().ruler.nearest(props.from ?? null)}
                aria-valuemin={0}
                aria-valuemax={FAR}
                aria-valuenow={props.min}
                aria-valuetext={t().ruler.lightYears(props.min)}
                onKeyDown={keys(() => props.min, setLo)}
            />
            <div
                class="rl-knob hi"
                style={{ left: `${toX(hi())}%` }}
                role="slider"
                tabindex="0"
                aria-label={t().ruler.farthest(props.from ?? null)}
                aria-valuemin={0}
                aria-valuemax={FAR}
                aria-valuenow={hi()}
                aria-valuetext={
                    props.max === null
                        ? t().ruler.any
                        : t().ruler.lightYears(props.max)
                }
                onKeyDown={keys(hi, setHi)}
            />
        </div>
    )
}

/** Button that opens a list under (or above) itself. */
export const Menu: Component<{
    button: JSX.Element
    class?: string
    /** Something to fill in, not a list to choose from. */
    dialog?: boolean
    children: (close: () => void) => JSX.Element
}> = (props) => {
    const [open, setOpen] = createSignal(false)
    let host!: HTMLDivElement
    let list!: HTMLDivElement
    const kind = () => (props.dialog ? "dialog" : "menu")
    const close = () => {
        setOpen(false)
        if (props.dialog) host.querySelector("button")?.focus()
    }
    createEffect(() => {
        if (!open()) return
        list.scrollIntoView({ block: "nearest" })
        const away = (e: Event) =>
            !host.contains(e.target as Node) && setOpen(false)
        const esc = (e: KeyboardEvent) => {
            // While typing with an Asian keyboard it takes back a character.
            if (e.key !== "Escape" || e.isComposing) return
            setOpen(false)
            host.querySelector("button")?.focus()
        }
        document.addEventListener("pointerdown", away)
        document.addEventListener("keydown", esc)
        onCleanup(() => {
            document.removeEventListener("pointerdown", away)
            document.removeEventListener("keydown", esc)
        })
    })
    return (
        <div class={`mn ${props.class ?? ""}`} ref={host}>
            <button
                type="button"
                aria-haspopup={kind()}
                aria-expanded={open()}
                onClick={() => setOpen(!open())}
            >
                {props.button}
            </button>
            <Show when={open()}>
                <div class="mn-list" role={kind()} ref={list}>
                    {props.children(close)}
                </div>
            </Show>
        </div>
    )
}

/** Width of an element, kept up to date. */
export function useWidth(el: () => HTMLElement): () => number {
    const [w, setW] = createSignal(0)
    onMount(() => {
        const ro = new ResizeObserver(([e]) => setW(e!.contentRect.width))
        ro.observe(el())
        onCleanup(() => ro.disconnect())
    })
    return w
}
