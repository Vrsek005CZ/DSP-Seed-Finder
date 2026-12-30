// Saving, and the page with everything that is saved.
import {
    Component,
    For,
    JSX,
    Show,
    createEffect,
    createSignal,
    onCleanup,
} from "solid-js"
import { Btn, Head, Menu } from "./controls"
import { StarPicture, SystemDrawing } from "./SystemDrawing"
import {
    SavedGalaxy,
    SavedSystem,
    Section,
    addSystem,
    asCard,
    closeMessage,
    content,
    exportAll,
    exportGalaxy,
    exportSystem,
    importFiles,
    isTaken,
    library,
    message,
    openGalaxy,
    removeEntry,
    renameEntry,
    sameName,
    whyNotAdd,
} from "./library"
import { NAME_LENGTH, cardTitle, readName, sentence } from "./model"
import { listAnd, lower, upper } from "./words"

/** A button that asks for a name and saves under it. */
export const SaveBox: Component<{
    label: string
    title: string
    section: Section
    /** Name offered when it opens. */
    name: () => string
    onSave: (name: string) => void
}> = (props) => (
    <Menu dialog class="sv" button={props.label}>
        {(close) => {
            const [text, setText] = createSignal(props.name())
            const name = () => readName(text())
            const taken = () => isTaken(props.section, name())
            let field!: HTMLInputElement
            queueMicrotask(() => field.select())
            return (
                <form
                    onSubmit={(e) => {
                        e.preventDefault()
                        if (!name()) return field.focus()
                        props.onSave(name())
                        close()
                    }}
                >
                    <label>
                        {props.title}
                        <input
                            ref={field}
                            value={text()}
                            maxLength={NAME_LENGTH}
                            placeholder="Name"
                            onInput={(e) => setText(e.currentTarget.value)}
                        />
                    </label>
                    <p>
                        {taken()
                            ? "Replaces what is saved under this name."
                            : "Kept in this browser, under Saved."}
                    </p>
                    <button type="submit" class="go">
                        {taken() ? "Replace" : "Save"}
                    </button>
                </form>
            )
        }}
    </Menu>
)

/** Name of a saved entry; it can be changed in place. */
const NameField: Component<{ section: Section; name: string }> = (props) => {
    const [bad, setBad] = createSignal<string>()
    const commit = (el: HTMLInputElement) => {
        const next = readName(el.value)
        const other = !sameName(next, props.name)
        if (!next) el.value = props.name
        else if (other && isTaken(props.section, next))
            return setBad("This name is already used.")
        else if (next !== props.name)
            renameEntry(props.section, props.name, next)
        setBad(undefined)
    }
    return (
        <input
            class="lb-name"
            classList={{ bad: !!bad() }}
            value={props.name}
            maxLength={NAME_LENGTH}
            aria-label="Name"
            aria-invalid={!!bad()}
            data-why={bad()}
            data-tip={bad() ? undefined : "Click to rename"}
            onChange={(e) => commit(e.currentTarget)}
            onKeyDown={(e) => {
                const el = e.currentTarget
                if (e.key === "Escape") {
                    el.value = props.name
                    setBad(undefined)
                }
                if (e.key === "Escape" || e.key === "Enter") el.blur()
            }}
        />
    )
}

const Entry: Component<{
    section: Section
    name: string
    picture: JSX.Element
    text: string
    action: JSX.Element
    onExport: () => void
}> = (props) => (
    <li class="lb-e">
        <div class="lb-p">{props.picture}</div>
        <div class="lb-t">
            <NameField section={props.section} name={props.name} />
            <p title={props.text}>{props.text}</p>
        </div>
        <div class="lb-b">
            {props.action}
            <button type="button" onClick={() => props.onExport()}>
                Export
            </button>
            <button
                type="button"
                onClick={() => removeEntry(props.section, props.name)}
            >
                Delete
            </button>
        </div>
    </li>
)

const STARS_SHOWN = 8
const GalaxyPicture: Component<{ galaxy: SavedGalaxy }> = (props) => (
    <svg width="236" height="56" viewBox="0 0 236 56" aria-hidden="true">
        <For each={props.galaxy.cards.slice(0, STARS_SHOWN)}>
            {(c, i) => (
                <g transform={`translate(${16 + i() * 26} 26)`}>
                    <StarPicture
                        stars={c.start ? ["G"] : c.variants[0]!.stars}
                        r={8}
                    />
                    <Show when={c.start}>
                        <circle r="13" class="lb-home" />
                    </Show>
                </g>
            )}
        </For>
        <Show when={props.galaxy.cards.length > STARS_SHOWN}>
            <text class="dr-note" x="222" y="31">
                +{props.galaxy.cards.length - STARS_SHOWN}
            </text>
        </Show>
    </svg>
)
const galaxyText = (g: SavedGalaxy) => {
    const cards = g.cards.map((c, i) => {
        const name = `${c.count > 1 ? `${c.count}× ` : ""}${cardTitle(asCard(c))}`
        return i && c.count === 1 ? lower(name) : name
    })
    const rate = g.resources === 100 ? "infinite" : `${g.resources}×`
    return `${upper(listAnd(cards))}; ${g.starCount} stars, ${rate} resources.`
}
const systemText = (s: SavedSystem) => {
    const [first, ...rest] = s.card.variants
    const text = sentence(asCard(s.card), first!)
    return rest.length
        ? `${text} Or ${rest.length > 1 ? `${rest.length} other options` : "another option"}.`
        : text
}

export const SavedPage: Component = () => {
    let file!: HTMLInputElement
    const empty = () => !library().galaxies.length && !library().systems.length
    return (
        <div class="fx-scroll ed lb">
            <div class="ed-top">
                <h1>Saved</h1>
                <div class="ed-or">
                    <button type="button" onClick={() => file.click()}>
                        Import from file
                    </button>
                    <Btn
                        name="Export all"
                        why={empty() ? "Nothing is saved yet." : null}
                        onClick={exportAll}
                    >
                        Export all
                    </Btn>
                    <input
                        ref={file}
                        type="file"
                        accept=".json,application/json"
                        multiple
                        hidden
                        onChange={(e) => {
                            const files = Array.from(e.currentTarget.files!)
                            // So that the same file can be chosen again.
                            e.currentTarget.value = ""
                            if (files.length) void importFiles(files)
                        }}
                    />
                </div>
            </div>
            <Head title="Galaxies" />
            <Show
                when={library().galaxies.length}
                fallback={
                    <p class="fx-hint">
                        No galaxy yet. Save above the cards on the left keeps
                        all of them together, with the number of stars and the
                        resources.
                    </p>
                }
            >
                <ul>
                    <For each={library().galaxies}>
                        {(g) => (
                            <Entry
                                section="galaxies"
                                name={g.name}
                                picture={<GalaxyPicture galaxy={g} />}
                                text={galaxyText(g)}
                                onExport={() => exportGalaxy(g)}
                                action={
                                    <button
                                        type="button"
                                        class="go"
                                        data-tip="Replaces the cards on the left"
                                        onClick={() => openGalaxy(g)}
                                    >
                                        Open
                                    </button>
                                }
                            />
                        )}
                    </For>
                </ul>
            </Show>
            <Head title="Systems" />
            <Show
                when={library().systems.length}
                fallback={
                    <p class="fx-hint">
                        No system yet. Open a card and choose Save system above
                        its drawing.
                    </p>
                }
            >
                <ul>
                    <For each={library().systems}>
                        {(s) => (
                            <Entry
                                section="systems"
                                name={s.name}
                                picture={
                                    <SystemDrawing
                                        card={asCard(s.card)}
                                        spec={s.card.variants[0]!}
                                        width={236}
                                        height={56}
                                    />
                                }
                                text={systemText(s)}
                                onExport={() => exportSystem(s)}
                                action={
                                    <Btn
                                        class="go"
                                        name="Add"
                                        tip="Adds it to the cards on the left"
                                        why={whyNotAdd(s)}
                                        onClick={() => addSystem(s)}
                                    >
                                        Add
                                    </Btn>
                                }
                            />
                        )}
                    </For>
                </ul>
            </Show>
        </div>
    )
}

export const SavedHelp: Component = () => (
    <>
        <Head title="Where it is kept" />
        <p class="fx-hint">
            Everything here stays in this browser on this computer. Clearing the
            browser data deletes it.
        </p>
        <Head title="Files" />
        <p class="fx-hint">
            Export makes a file that you can keep, move to another computer or
            send to somebody. Import adds what is in a file and never replaces
            what is already here.
        </p>
    </>
)

/** Says what has just happened, with a way back. */
export const MessageBar: Component = () => {
    createEffect(() => {
        const m = message()
        if (!m || m.bad) return
        if (!m.undo) {
            const timer = setTimeout(closeMessage, 5000)
            onCleanup(() => clearTimeout(timer))
        } else if (content() !== m.content) closeMessage()
    })
    return (
        <div class="ms" role="status">
            <Show when={message()}>
                {(m) => (
                    <div classList={{ bad: m().bad }}>
                        <span>{m().text}</span>
                        <Show when={m().undo}>
                            <button
                                type="button"
                                class="undo"
                                onClick={() => {
                                    m().undo!()
                                    closeMessage()
                                }}
                            >
                                Undo
                            </button>
                        </Show>
                        <button
                            type="button"
                            class="fx-x"
                            aria-label="Close"
                            onClick={closeMessage}
                        />
                    </div>
                )}
            </Show>
        </div>
    )
}
