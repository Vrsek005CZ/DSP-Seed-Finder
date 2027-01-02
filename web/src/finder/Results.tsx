// What the search has found, and how it goes.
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
} from "solid-js"
import { CompareBar, ComparePanel, SystemFacts, Values } from "./ComparePanel"
import {
    chosen,
    isBeside,
    isPicked,
    isTooMany,
    ordered,
    showsFacts,
    showsResources,
} from "./compare"
import { Btn, Check, Head, Menu, Stepper } from "./controls"
import { isPreparedFor } from "./core"
import { FastSearch } from "./FastSearch"
import {
    aboutFound,
    distances,
    exportFinds,
    exportTable,
    nameForSearch,
    saveSearch,
    setupOfRun,
    whyNotKept,
} from "./finds"
import { MapStar, choose, seed, setSeed } from "./galaxy"
import { canKeep } from "./keeper"
import { t } from "./lang"
import { packSetup, replaceCards, setPage, showSetup } from "./library"
import {
    INFINITE,
    Setup,
    cardName,
    readSetup,
    sentence,
    setState,
} from "./model"
import { place, readyCount } from "./prepared"
import {
    ENOUGH,
    MOST_THREADS,
    blocked,
    broken,
    finished,
    found,
    isBegun,
    isFull,
    isOver,
    loadSystems,
    odds,
    pause,
    query,
    range,
    run,
    runRange,
    search,
    searching,
    setRange,
    setStops,
    setThreads,
    share,
    speed,
    stops,
    systems,
    threads,
    upToDate,
    waiting,
} from "./search"
import {
    EVERY_SEED,
    MOST_FOUND,
    SeedRange,
    rangeOrAll,
    readTyped,
} from "./seeds"
import { SaveBox } from "./Saved"
import { StarPicture, SystemDrawing } from "./SystemDrawing"

const whyNoSearch = () => {
    const why = blocked()
    return why && t().search.blocked[why]
}

/** Opens a found galaxy with the settings it was found with. */
export function openFound(n: number) {
    const { starCount, resourceMultiplier } = run()!.query.game
    setState({ starCount, resources: resourceMultiplier })
    setSeed(n)
    const first = systems[n]?.flat()[0]
    setPage("galaxy")
    if (first) openAt = { seed: n, star: first.index }
}
/** The star to choose once the galaxy is here. */
let openAt: { seed: number; star: number } | null = null
export function chooseFound(n: number) {
    if (openAt?.seed === n) choose(openAt.star)
    openAt = null
}

// ---------- left: the search under the cards ----------

const Bar: Component = () => (
    <div class="sr-bar" aria-hidden="true">
        <i style={{ width: `${share()}%` }} />
    </div>
)

const secondsLeft = () => (upToDate() && odds()?.seconds) || null

/** Seconds after which it is worth saying that there is a faster way. */
const LONG = 120
const canBeFaster = () =>
    canKeep &&
    place() !== "locked" &&
    !readyCount() &&
    isPreparedFor(query().game) &&
    (odds()?.seconds ?? 0) > LONG

const SeedField: Component<{ end: keyof SeedRange }> = (props) => {
    let field!: HTMLInputElement
    // What cannot be read stays as it was typed.
    createEffect(
        on(range, (r) => {
            const n = r[props.end]
            if (Number.isNaN(n)) return
            field.value = n === EVERY_SEED[props.end] ? "" : String(n)
        }),
    )
    const bad = () => blocked() === "range"
    return (
        <input
            ref={field}
            class="fx-amount num"
            classList={{ bad: bad() }}
            placeholder={String(EVERY_SEED[props.end])}
            autocomplete="off"
            aria-label={t().search.range[props.end]}
            aria-invalid={bad()}
            data-why={bad() ? t().search.blocked.range : undefined}
            data-tip={bad() ? undefined : t().search.range.hint}
            onChange={(e) => {
                const typed = readTyped(e.currentTarget.value, props.end)
                setRange({ ...range(), ...(typed ?? { [props.end]: NaN }) })
            }}
            onKeyDown={(e) =>
                e.key === "Enter" && !e.isComposing && e.currentTarget.blur()
            }
        />
    )
}
/** Which seeds to look through. */
const RangeBox: Component = () => (
    <div class="sr-seeds">
        <span>{t().search.range.label}</span>
        <SeedField end="first" />
        <span>{t().search.range.to}</span>
        <SeedField end="last" />
        <button
            type="button"
            class="fx-x"
            hidden={!rangeOrAll(range())}
            aria-label={t().search.range.all}
            title={t().search.range.all}
            onClick={() => setRange(EVERY_SEED)}
        />
    </div>
)

const StopsCheck: Component = () => (
    <div class="sr-stops">
        <Check text={t().search.stops(ENOUGH)} on={stops()} set={setStops} />
    </div>
)
const PauseButton: Component = () => (
    <button type="button" class="hot" onClick={pause}>
        <b>{t().search.stop}</b>
        <span>{t().search.brief(found().length, share())}</span>
        <Bar />
    </button>
)

export const SearchBox: Component = () => {
    const isBegunNow = () => upToDate() && isBegun()
    return (
        <div class="fx-go">
            <RangeBox />
            <div class="rare">
                <Show
                    when={!blocked() && odds()}
                    fallback={
                        <>
                            <span>{t().search.rarity}</span>
                            <span>
                                {blocked()
                                    ? t().search.noRarity
                                    : t().search.measuring}
                            </span>
                        </>
                    }
                >
                    {(o) => (
                        <>
                            <span>{t().search.odds(o().one, o().tried)}</span>
                            <span hidden={upToDate() && finished()}>
                                {o().seconds === null
                                    ? t().search.measuring
                                    : t().search.takes(
                                          o().seconds!,
                                          isBegunNow(),
                                          !!rangeOrAll(range()),
                                      )}
                            </span>
                        </>
                    )}
                </Show>
                <Show when={!blocked() && canBeFaster()}>
                    <button type="button" onClick={() => setPage("results")}>
                        {t().search.faster}
                    </button>
                </Show>
            </div>
            <StopsCheck />
            <Show when={!searching()} fallback={<PauseButton />}>
                <Btn
                    class="hot"
                    name={t().search.start}
                    why={whyNoSearch()}
                    onClick={() => {
                        setPage("results")
                        if (!upToDate() || !isOver()) search()
                    }}
                >
                    <Show
                        when={isBegunNow()}
                        fallback={
                            <>
                                <b>{t().search.start}</b>
                                <span>
                                    {blocked() === "range"
                                        ? t().search.range.bad
                                        : t().search.seeds(rangeOrAll(range()))}
                                </span>
                            </>
                        }
                    >
                        <b>{isOver() ? t().search.results : t().search.goOn}</b>
                        <span>{t().search.brief(found().length, share())}</span>
                        <Bar />
                    </Show>
                </Btn>
            </Show>
        </div>
    )
}

// ---------- left: what the results were searched for ----------

/** Opens the cards of the results, also when there are other ones now. */
function change(setup: Setup) {
    if (!upToDate()) {
        const [r, before] = [runRange(), range()]
        replaceCards(
            t().search.putBack,
            () =>
                batch(() => {
                    showSetup(packSetup(setup), "")
                    setRange(r)
                }),
            () => setRange(before),
        )
    }
    setPage("cards")
}

export const SearchedPanel: Component = () => {
    const setup = createMemo(() => {
        const packed = setupOfRun()
        return packed && readSetup(packed)
    })
    const game = () => run()!.query.game
    const canGoOn = () => upToDate() && !isOver()
    const Fact: Component<{ name: string; value: string }> = (props) => (
        <div>
            <dt>{props.name}</dt>
            <dd class="num">{props.value}</dd>
        </div>
    )
    return (
        <aside class="fx-left">
            <div class="fx-scroll">
                <Head title={t().search.searched}>
                    <Show when={setup()}>
                        {(s) => (
                            <button
                                type="button"
                                data-tip={t().search.changeTip}
                                onClick={() => change(s())}
                            >
                                {t().search.change}
                            </button>
                        )}
                    </Show>
                </Head>
                <dl class="sd-facts">
                    <Fact
                        name={t().search.range.label}
                        value={t().search.between(rangeOrAll(runRange()))}
                    />
                    <Fact
                        name={t().top.stars}
                        value={String(game().starCount)}
                    />
                    <Fact
                        name={t().top.resources}
                        value={
                            game().resourceMultiplier === INFINITE
                                ? t().top.infinite
                                : `${game().resourceMultiplier}×`
                        }
                    />
                </dl>
                <Show
                    when={setup()}
                    fallback={<p class="fx-hint">{t().search.noCards}</p>}
                >
                    {(s) => (
                        <ul class="cds">
                            <For each={s().cards}>
                                {(c) => (
                                    <li class="cd sd">
                                        <b>{cardName(c, s().cards)}</b>
                                        <For each={c.variants}>
                                            {(v) => (
                                                <div>
                                                    <SystemDrawing
                                                        card={c}
                                                        spec={v}
                                                        width={236}
                                                        height={56}
                                                    />
                                                    <p>{sentence(c, v, s())}</p>
                                                </div>
                                            )}
                                        </For>
                                    </li>
                                )}
                            </For>
                        </ul>
                    )}
                </Show>
            </div>
            <Show when={searching() || canGoOn()}>
                <div class="fx-go sd-go">
                    <StopsCheck />
                    <Show when={!searching()} fallback={<PauseButton />}>
                        <Btn
                            class="hot"
                            name={t().search.goOn}
                            why={whyNoSearch()}
                            onClick={() => search()}
                        >
                            <b>{t().search.goOn}</b>
                            <span>
                                {t().search.brief(found().length, share())}
                            </span>
                            <Bar />
                        </Btn>
                    </Show>
                </div>
            </Show>
        </aside>
    )
}

// ---------- the page ----------

const System: Component<{ star: MapStar }> = (props) => (
    <span class="rs-s">
        <svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden="true">
            <StarPicture stars={[props.star.kind]} r={7} />
        </svg>
        <span>
            <b>{props.star.name}</b>
            <small>{aboutFound(props.star)}</small>
        </span>
    </span>
)

const Row: Component<{ seed: number }> = (props) => {
    let row!: HTMLLIElement
    const [isNear, setNear] = createSignal(false)
    const stars = () => (isNear() ? systems[props.seed]?.flat() : undefined)
    onMount(() => {
        // Only what is looked at.
        const seen = new IntersectionObserver((list) => {
            if (!list.some((e) => e.isIntersecting)) return
            seen.disconnect()
            setNear(true)
            void loadSystems(props.seed, true)
        })
        seen.observe(row)
        onCleanup(() => seen.disconnect())
    })
    return (
        <li ref={row} classList={{ on: seed() === props.seed }}>
            <button
                type="button"
                class="rs-l-b"
                onClick={() => openFound(props.seed)}
            >
                <span class="rs-n num">
                    {props.seed}
                    <Values seed={props.seed} />
                </span>
                <span class="rs-a">
                    <For each={stars()}>
                        {(star) => (
                            <span
                                class="rs-y"
                                classList={{
                                    picked: isPicked(props.seed, star),
                                }}
                            >
                                <System star={star} />
                                <SystemFacts star={star} />
                            </span>
                        )}
                    </For>
                    <Show when={stars() && distances(props.seed).length}>
                        <span class="rs-d">
                            <For each={distances(props.seed)}>
                                {(text) => <small>{text}</small>}
                            </For>
                        </span>
                    </Show>
                </span>
            </button>
        </li>
    )
}

/** Saves the finds, or writes them into a file. */
const Keep: Component = () => {
    /** Percent of the table that is done; null = none is being made. */
    const [done, setDone] = createSignal<number | null>(null)
    const table = async () => {
        if (done() !== null) return
        setDone(0)
        await exportTable(setDone)
        setDone(null)
    }
    return (
        <Show
            when={!whyNotKept()}
            fallback={
                <Btn why={whyNotKept()} onClick={() => {}}>
                    {t().search.save}
                </Btn>
            }
        >
            <SaveBox
                label={t().search.save}
                title={t().search.saveAs}
                section="searches"
                name={nameForSearch}
                onSave={saveSearch}
            />
            <Menu
                class="sv"
                button={
                    done() === null
                        ? t().search.export
                        : t().search.exporting(done()!)
                }
            >
                {(close) => (
                    <>
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                exportFinds()
                                close()
                            }}
                        >
                            {t().search.exportFile}
                        </button>
                        <Btn
                            role="menuitem"
                            why={isTooMany() ? t().compare.tooMany : null}
                            onClick={() => {
                                void table()
                                close()
                            }}
                        >
                            {t().search.exportTable}
                        </Btn>
                    </>
                )}
            </Menu>
        </Show>
    )
}

/** So many rows are there at once, until more of them are asked for. */
const ROWS = 500

export const ResultsPage: Component = () => {
    const [rows, setRows] = createSignal(ROWS)
    createEffect(
        on(
            () => run()?.key,
            () => setRows(ROWS),
            { defer: true },
        ),
    )
    const [copied, setCopied] = createSignal(false)
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(ordered().join("\n"))
            setCopied(true)
        } catch {
            // Not allowed here; the numbers can still be selected.
        }
    }
    createEffect(() => {
        if (!copied()) return
        const timer = setTimeout(() => setCopied(false), 2000)
        onCleanup(() => clearTimeout(timer))
    })
    const state = createMemo(() =>
        searching()
            ? waiting()
                ? t().search.waiting
                : t().search.running
            : broken()
              ? t().search.broken
              : finished()
                ? t().search.finished
                : isFull()
                  ? found().length < MOST_FOUND
                      ? t().search.full(found().length)
                      : t().search.most(MOST_FOUND)
                  : t().search.paused,
    )
    return (
        <Show
            when={run()}
            fallback={
                <div class="fx-empty">
                    <h1>{t().search.emptyTitle}</h1>
                    <p>{t().search.empty}</p>
                    <Btn
                        class="rs-go"
                        name={t().search.start}
                        why={whyNoSearch()}
                        onClick={() => search()}
                    >
                        {t().search.start}
                    </Btn>
                </div>
            }
        >
            {(r) => (
                <div class="fx-scroll rs">
                    <div class="rs-top">
                        <h1>{t().search.found(found().length)}</h1>
                        <Show when={found().length}>
                            <div class="ed-or">
                                <Keep />
                                <button type="button" onClick={copy}>
                                    {copied()
                                        ? t().search.copied
                                        : t().search.copy}
                                </button>
                            </div>
                        </Show>
                        <p>
                            {state()}{" "}
                            {t().search.checked(
                                r().next - r().first,
                                share(),
                                rangeOrAll(runRange()),
                            )}
                        </p>
                        <Show when={found().length}>
                            <CompareBar />
                        </Show>
                        <Bar />
                    </div>
                    <Show when={!upToDate() && !searching()}>
                        <p class="rs-old">
                            {t().search.outdated}{" "}
                            <Btn why={whyNoSearch()} onClick={() => search()}>
                                {t().search.startNew}
                            </Btn>
                        </p>
                    </Show>
                    <Show
                        when={found().length}
                        fallback={
                            <p class="rs-none">
                                {searching()
                                    ? t().search.nothingYet
                                    : finished()
                                      ? t().search.nothingAtAll(
                                            !!rangeOrAll(runRange()),
                                        )
                                      : t().search.nothing}
                            </p>
                        }
                    >
                        <ul
                            class="rs-l"
                            classList={{
                                open: showsResources(),
                                beside: isBeside(),
                                wide:
                                    showsResources() ||
                                    showsFacts() ||
                                    chosen().length > 0,
                            }}
                        >
                            <For each={ordered().slice(0, rows())}>
                                {(n) => <Row seed={n} />}
                            </For>
                        </ul>
                        <Show when={ordered().length > rows()}>
                            <p class="rs-old">
                                {t().search.shown(rows(), ordered().length)}{" "}
                                <button
                                    type="button"
                                    onClick={() => setRows(rows() + ROWS)}
                                >
                                    {t().search.showMore}
                                </button>
                            </p>
                        </Show>
                    </Show>
                </div>
            )}
        </Show>
    )
}

// ---------- right ----------

export const SearchPanel: Component = () => (
    <>
        <Head title={t().search.howFar}>
            <Show when={isBegun() && upToDate() && !searching()}>
                <button type="button" onClick={() => search(true)}>
                    {t().search.again}
                </button>
            </Show>
        </Head>
        <dl class="gx-facts">
            <div>
                <dt>{t().search.speed}</dt>
                <dd class="num">
                    {searching() && speed()
                        ? t().search.perSecond(speed())
                        : "–"}
                </dd>
            </div>
            <div>
                <dt>{t().search.left}</dt>
                <dd class="num">
                    {secondsLeft() === null
                        ? "–"
                        : t().search.time(secondsLeft()!)}
                </dd>
            </div>
        </dl>
        <Show when={!searching() && found().length}>
            <ComparePanel />
        </Show>
        <FastSearch />
        <Head title={t().search.power} />
        <div class="rs-power">
            <Stepper
                label={t().search.threads}
                value={threads()}
                min={1}
                max={MOST_THREADS}
                top={t().search.threadsTop}
                onChange={setThreads}
            />
        </div>
        <p class="fx-hint">{t().search.threadsHint(MOST_THREADS)}</p>
        <Head title={t().search.howTitle} />
        <p class="fx-hint">{t().search.how}</p>
    </>
)

/** Goes through the found galaxies; shown when the seed is one of them. */
export const FoundSteps: Component = () => {
    const at = createMemo(() => ordered().indexOf(seed()))
    const go = (by: number) => {
        const n = ordered()[at() + by]
        if (n !== undefined) openFound(n)
    }
    return (
        <Show when={run() && at() >= 0}>
            <div class="gx-steps">
                <Btn
                    aria-label={t().search.previous}
                    tip={t().search.previous}
                    disabled={at() === 0}
                    onClick={() => go(-1)}
                >
                    <i class="prev" />
                </Btn>
                <button type="button" onClick={() => setPage("results")}>
                    {t().search.position(at() + 1, found().length)}
                </button>
                <Btn
                    aria-label={t().search.next}
                    tip={t().search.next}
                    disabled={at() === found().length - 1}
                    onClick={() => go(1)}
                >
                    <i class="next" />
                </Btn>
            </div>
        </Show>
    )
}
