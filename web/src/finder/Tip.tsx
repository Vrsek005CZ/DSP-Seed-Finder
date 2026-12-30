// The little box that says why something cannot be chosen. One box serves the
// whole page: it opens over any element with data-why (the reason) or data-tip
// (its name), on hover, on keyboard focus and on a tap.
import { Component, Show, createSignal, onCleanup, onMount } from "solid-js"

const GAP = 8

export const TipLayer: Component = () => {
    const [tip, setTip] = createSignal<{ name: string; why: string } | null>(
        null,
    )
    let box: HTMLDivElement | undefined
    let host: Element | null = null
    let timer = 0
    let pointer = { x: -1, y: -1 }

    const hide = () => {
        clearTimeout(timer)
        host?.removeAttribute("aria-describedby")
        host = null
        setTip(null)
    }
    const show = () => {
        if (!host?.isConnected) return hide()
        const name = host.getAttribute("data-tip") ?? ""
        const why = host.getAttribute("data-why") ?? ""
        if (!name && !why) return setTip(null)
        setTip({ name, why })
        host.setAttribute("aria-describedby", "tip")
        // Above the element, or below it when there is no room.
        const at = host.getBoundingClientRect()
        const { offsetWidth: w, offsetHeight: h } = box!
        const x = at.left + at.width / 2 - w / 2
        const y = at.top - h - GAP
        box!.style.left = `${Math.max(GAP, Math.min(x, innerWidth - w - GAP))}px`
        box!.style.top = `${y < GAP ? at.bottom + GAP : y}px`
    }
    const over = (e: Event) => {
        if (e instanceof PointerEvent) pointer = { x: e.clientX, y: e.clientY }
        turnTo(e.target)
    }
    const turnTo = (target: EventTarget | null) => {
        const next =
            target instanceof Element
                ? target.closest("[data-why], [data-tip]")
                : null
        if (next === host) return
        const wasOpen = tip() !== null
        hide()
        if (!next) return
        host = next
        // A short pause, so that nothing flickers on the way across the page.
        timer = window.setTimeout(show, wasOpen ? 0 : 120)
    }
    // The page moved under the pointer: look at what is there now.
    const scrolled = () => {
        hide()
        timer = window.setTimeout(
            () => turnTo(document.elementFromPoint(pointer.x, pointer.y)),
            100,
        )
    }
    // A click can change what the element says, or lock it.
    const again = () => host && window.setTimeout(() => host && show())
    // Stays closed until the pointer or the focus moves on.
    const key = (e: KeyboardEvent) => e.key === "Escape" && setTip(null)

    onMount(() => {
        const on: [string, (e: never) => unknown][] = [
            ["pointerover", over],
            ["pointermove", over],
            ["focusin", over],
            ["focusout", hide],
            ["click", again],
            ["keydown", key],
            ["scroll", scrolled],
        ]
        for (const [name, fn] of on)
            document.addEventListener(name, fn as EventListener, true)
        document.documentElement.addEventListener("pointerleave", hide)
        onCleanup(() => {
            clearTimeout(timer)
            for (const [name, fn] of on)
                document.removeEventListener(name, fn as EventListener, true)
            document.documentElement.removeEventListener("pointerleave", hide)
        })
    })
    return (
        <Show when={tip()}>
            {(t) => (
                <div class="tip" id="tip" role="tooltip" ref={box}>
                    <Show when={t().name}>
                        <b>{t().name}</b>
                    </Show>
                    {t().why}
                </div>
            )}
        </Show>
    )
}
