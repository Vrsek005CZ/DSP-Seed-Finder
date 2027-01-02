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
import { t } from "./lang"
import { StarPicture, SystemDrawing } from "./SystemDrawing"
import {
    SavedGalaxy,
    SavedSearch,
    SavedSystem,
    Section,
    addAndTell,
    asCard,
    closeMessage,
    content,
    exportAll,
    exportGalaxy,
    exportSearch,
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
import { NAME_LENGTH, readName, sentence, systemFacts } from "./model"
import { rangeOrAll, shareOf } from "./seeds"

/** A button that asks for a name and saves under it. */
export const SaveBox: Component<{
    label: string
    title: string
    section: Section
    /** Something that is not saved. */
    note?: string | null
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
                            placeholder={t().saved.name}
                            onInput={(e) => setText(e.currentTarget.value)}
                        />
                    </label>
                    <p>
                        {taken() ? t().saved.replaceNote : t().saved.saveNote}{" "}
                        {props.note}
                    </p>
                    <button type="submit" class="go">
                        {taken() ? t().saved.replace : t().saved.save}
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
            return setBad(t().saved.nameTaken)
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
            aria-label={t().saved.name}
            aria-invalid={!!bad()}
            data-why={bad()}
            data-tip={bad() ? undefined : t().saved.rename}
            onChange={(e) => commit(e.currentTarget)}
            onKeyDown={(e) => {
                const el = e.currentTarget
                if (e.isComposing) return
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
                {t().saved.export}
            </button>
            <button
                type="button"
                onClick={() => removeEntry(props.section, props.name)}
            >
                {t().saved.delete}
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
const galaxyText = (g: SavedGalaxy) =>
    t().saved.galaxyText(
        g.cards.map((c) => systemFacts(c)),
        g.starCount,
        g.resources === 100 ? null : g.resources,
    )
const searchText = (s: SavedSearch) =>
    t().join([
        t().saved.searchText(
            s.found.length,
            rangeOrAll(s),
            s.next > s.last ? null : shareOf(s),
        ),
        galaxyText(s),
    ])
const systemText = (s: SavedSystem) => {
    const [first, ...rest] = s.card.variants
    const text = sentence(asCard(s.card), first!)
    return rest.length
        ? t().join([text, t().saved.moreOptions(rest.length)])
        : text
}

export const SavedPage: Component<{
    onShow: (s: SavedSearch) => void
}> = (props) => {
    let file!: HTMLInputElement
    const empty = () => Object.values(library()).every((list) => !list.length)
    return (
        <div class="fx-scroll ed lb">
            <div class="ed-top">
                <h1>{t().saved.title}</h1>
                <div class="ed-or">
                    <button type="button" onClick={() => file.click()}>
                        {t().saved.import}
                    </button>
                    <Btn
                        name={t().saved.exportAll}
                        why={empty() ? t().saved.nothing : null}
                        onClick={exportAll}
                    >
                        {t().saved.exportAll}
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
            <Head title={t().saved.galaxies} />
            <Show
                when={library().galaxies.length}
                fallback={<p class="fx-hint">{t().saved.noGalaxy}</p>}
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
                                        data-tip={t().saved.openTip}
                                        onClick={() => openGalaxy(g)}
                                    >
                                        {t().saved.open}
                                    </button>
                                }
                            />
                        )}
                    </For>
                </ul>
            </Show>
            <Head title={t().saved.systems} />
            <Show
                when={library().systems.length}
                fallback={<p class="fx-hint">{t().saved.noSystem}</p>}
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
                                        name={t().saved.add}
                                        tip={t().saved.addTip}
                                        why={whyNotAdd(s)}
                                        onClick={() => addAndTell(s)}
                                    >
                                        {t().saved.add}
                                    </Btn>
                                }
                            />
                        )}
                    </For>
                </ul>
            </Show>
            <Head title={t().saved.searches} />
            <Show
                when={library().searches.length}
                fallback={<p class="fx-hint">{t().saved.noSearch}</p>}
            >
                <ul>
                    <For each={library().searches}>
                        {(s) => (
                            <Entry
                                section="searches"
                                name={s.name}
                                picture={<GalaxyPicture galaxy={s} />}
                                text={searchText(s)}
                                onExport={() => exportSearch(s)}
                                action={
                                    <button
                                        type="button"
                                        class="go"
                                        data-tip={t().saved.showTip}
                                        onClick={() => props.onShow(s)}
                                    >
                                        {t().saved.show}
                                    </button>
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
        <Head title={t().saved.whereTitle} />
        <p class="fx-hint">{t().saved.where}</p>
        <Head title={t().saved.filesTitle} />
        <p class="fx-hint">{t().saved.files}</p>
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
                                {t().done.undo}
                            </button>
                        </Show>
                        <button
                            type="button"
                            class="fx-x"
                            aria-label={t().done.close}
                            onClick={closeMessage}
                        />
                    </div>
                )}
            </Show>
        </div>
    )
}
