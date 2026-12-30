// Small controls shared by the card editor and the planet panel.
import {
    Component,
    For,
    JSX,
    Show,
    createEffect,
    createSignal,
    onCleanup,
    onMount,
} from "solid-js"
import { RESOURCES, ResourceInfo, ResourceKey, resourceInfo } from "./game"
import {
    FAR,
    Wanted,
    formatAmount,
    parseAmount,
    toggleWanted,
    wantedKeys,
} from "./model"

export const Head: Component<{ title: string; children?: JSX.Element }> = (
    props,
) => (
    <div class="fx-head">
        <h2>{props.title}</h2>
        <div class="fx-note">{props.children}</div>
    </div>
)

/** Least amount of a resource; empty = any amount. */
export const AmountInput: Component<{
    resource: ResourceInfo
    value: number
    onChange: (n: number) => void
}> = (props) => {
    const shown = () =>
        props.value ? formatAmount(props.value, props.resource.unit) : ""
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
            classList={{ bad: bad() }}
            value={shown()}
            placeholder="any amount"
            title={
                props.resource.unit === "/s"
                    ? "At least this much per second, for example 2.5"
                    : "At least this much, for example 800k or 1.5M"
            }
            aria-label={`Least amount of ${props.resource.name}`}
            aria-invalid={bad()}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => commit(e.currentTarget)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
    )
}

const GROUPS: { name: string; group: ResourceInfo["group"] }[] = [
    { name: "Ores", group: "common" },
    { name: "Rare", group: "rare" },
    { name: "Giants", group: "gas" },
    { name: "Oceans", group: "ocean" },
]

export const ResourcePicker: Component<{
    wanted: Wanted
    allowed: Set<ResourceKey>
    /** Said about resources that cannot occur here. */
    why: string
    compact?: boolean
    edit: (fn: (w: Wanted) => void) => void
}> = (props) => {
    const on = (key: ResourceKey) => props.wanted[key] !== undefined
    const groups = () =>
        GROUPS.map((g) => ({
            ...g,
            items: RESOURCES.filter(
                (r) =>
                    r.group === g.group &&
                    (!props.compact || on(r.key) || props.allowed.has(r.key)),
            ),
        })).filter((g) => g.items.length)
    const setAmount = (key: ResourceKey, n: number) =>
        props.edit((w) => (w[key] = n))
    return (
        <div class="rp" classList={{ compact: props.compact }}>
            <For each={groups()}>
                {(g) => (
                    <div class={`rp-group ${g.group}`}>
                        <h3>{g.name}</h3>
                        <div class="rp-items">
                            <For each={g.items}>
                                {(r) => (
                                    <div
                                        class="rp-item"
                                        classList={{
                                            on: on(r.key),
                                            never: !props.allowed.has(r.key),
                                        }}
                                    >
                                        <button
                                            type="button"
                                            aria-pressed={on(r.key)}
                                            disabled={
                                                !on(r.key) &&
                                                !props.allowed.has(r.key)
                                            }
                                            title={
                                                props.allowed.has(r.key)
                                                    ? r.name
                                                    : `${r.name}: ${props.why}`
                                            }
                                            onClick={() =>
                                                props.edit((w) =>
                                                    toggleWanted(w, r.key),
                                                )
                                            }
                                        >
                                            <img src={r.icon} alt="" />
                                            <span>{r.name}</span>
                                        </button>
                                        <Show
                                            when={
                                                !props.compact &&
                                                on(r.key) &&
                                                r.unit
                                            }
                                        >
                                            <AmountInput
                                                resource={r}
                                                value={props.wanted[r.key]!}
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
            <Show when={props.compact && wantedKeys(props.wanted).length}>
                <ul class="rp-list">
                    <For each={wantedKeys(props.wanted)}>
                        {(key) => {
                            const r = resourceInfo(key)
                            return (
                                <li>
                                    <img src={r.icon} alt="" />
                                    <span>{r.name}</span>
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
                                        aria-label={`Remove ${r.name}`}
                                        onClick={() =>
                                            props.edit((w) =>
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
    onChange: (n: number) => void
}> = (props) => {
    const step = () => props.step ?? 1
    const set = (n: number) =>
        props.onChange(+Math.min(props.max, Math.max(props.min, n)).toFixed(2))
    const unset = () => props.none !== undefined && props.value <= props.min
    return (
        <div class="st" classList={{ on: !unset() }}>
            <span class="st-k">{props.label}</span>
            <button
                type="button"
                aria-label={`Less: ${props.label}`}
                disabled={props.value <= props.min}
                onClick={() => set(props.value - step())}
            >
                −
            </button>
            <output class="num">
                {unset()
                    ? props.none
                    : `${props.prefix ?? ""}${props.value}${props.unit ?? ""}`}
            </output>
            <button
                type="button"
                aria-label={`More: ${props.label}`}
                disabled={props.value >= props.max}
                onClick={() => set(props.value + step())}
            >
                +
            </button>
        </div>
    )
}

/** Distance from the start on a ruler in light years, with two handles. */
export const DistanceRuler: Component<{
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
        props.onChange(props.min, n >= FAR ? null : Math.max(n, props.min + 1))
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
                            {n === 0 ? "start" : n === FAR ? "any" : n}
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
                aria-label="Nearest distance from the start"
                aria-valuemin={0}
                aria-valuemax={FAR}
                aria-valuenow={props.min}
                aria-valuetext={`${props.min} light years`}
                onKeyDown={keys(() => props.min, setLo)}
            />
            <div
                class="rl-knob hi"
                style={{ left: `${toX(hi())}%` }}
                role="slider"
                tabindex="0"
                aria-label="Farthest distance from the start"
                aria-valuemin={0}
                aria-valuemax={FAR}
                aria-valuenow={hi()}
                aria-valuetext={
                    props.max === null ? "any" : `${props.max} light years`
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
    children: (close: () => void) => JSX.Element
}> = (props) => {
    const [open, setOpen] = createSignal(false)
    let host!: HTMLDivElement
    createEffect(() => {
        if (!open()) return
        const away = (e: Event) =>
            !host.contains(e.target as Node) && setOpen(false)
        const esc = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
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
                aria-haspopup="menu"
                aria-expanded={open()}
                onClick={() => setOpen(!open())}
            >
                {props.button}
            </button>
            <Show when={open()}>
                <div class="mn-list" role="menu">
                    {props.children(() => setOpen(false))}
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
