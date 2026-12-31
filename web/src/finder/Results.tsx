// What the search has found, and how it goes.
import {
    Component,
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    onCleanup,
    onMount,
} from "solid-js"
import { Btn, Head, Stepper } from "./controls"
import { isPreparedFor } from "./core"
import { FastSearch } from "./FastSearch"
import { choose, seed, setSeed } from "./galaxy"
import { canKeep } from "./keeper"
import { t } from "./lang"
import { page, setPage } from "./library"
import { setState } from "./model"
import { place, readyCount } from "./prepared"
import {
    ALL_SEEDS,
    FoundStar,
    MOST_THREADS,
    blocked,
    broken,
    finished,
    found,
    isFull,
    loadSystems,
    odds,
    pause,
    query,
    run,
    search,
    searching,
    setThreads,
    speed,
    systems,
    threads,
    upToDate,
    waiting,
} from "./search"
import { StarPicture } from "./SystemDrawing"

const whyNoSearch = () => {
    const why = blocked()
    return why && t().search.blocked[why]
}
const share = () => ((run()?.next ?? 0) / ALL_SEEDS) * 100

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

// ---------- left, under the cards ----------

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

export const SearchBox: Component = () => {
    const goesOn = () => upToDate() && !finished() && !!run()?.next
    return (
        <div class="fx-go">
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
                            <span>
                                {o().seconds === null
                                    ? t().search.measuring
                                    : t().search.takes(
                                          o().seconds!,
                                          upToDate() && !!run()?.next,
                                      )}
                            </span>
                        </>
                    )}
                </Show>
                <Show
                    when={!blocked() && canBeFaster() && page() !== "results"}
                >
                    <button type="button" onClick={() => setPage("results")}>
                        {t().search.faster}
                    </button>
                </Show>
            </div>
            <Show
                when={!searching()}
                fallback={
                    <button type="button" class="hot" onClick={pause}>
                        <b>{t().search.stop}</b>
                        <span>{t().search.brief(found().length, share())}</span>
                        <Bar />
                    </button>
                }
            >
                <Btn
                    class="hot"
                    name={t().search.start}
                    why={whyNoSearch()}
                    onClick={() => {
                        setPage("results")
                        if (!upToDate() || !finished()) search()
                    }}
                >
                    <Show
                        when={upToDate() && run()?.next}
                        fallback={
                            <>
                                <b>{t().search.start}</b>
                                <span>{t().search.all}</span>
                            </>
                        }
                    >
                        <b>{goesOn() ? t().search.goOn : t().search.results}</b>
                        <span>{t().search.brief(found().length, share())}</span>
                        <Bar />
                    </Show>
                </Btn>
            </Show>
        </div>
    )
}

// ---------- the page ----------

const System: Component<{ star: FoundStar }> = (props) => (
    <span class="rs-s">
        <svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden="true">
            <StarPicture stars={[props.star.kind]} r={7} />
        </svg>
        <span>
            <b>{props.star.name}</b>
            <small>
                {props.star.index
                    ? t().search.star(
                          props.star.kind,
                          +props.star.distance.toFixed(1),
                      )
                    : t().left.starting}
            </small>
        </span>
    </span>
)

/** At most so many distances are written for one galaxy. */
const MOST_LINKS = 4
/** How far from each other the systems are, where the cards ask about it. */
function distances(seed: number): string[] {
    const all = systems[seed]
    if (!all) return []
    return run()!
        .query.cards.flatMap((card, i) =>
            (card.links ?? []).flatMap(({ to }) =>
                all[i]!.flatMap((a, j) =>
                    all[to]!.slice(to === i ? j + 1 : 0).map((b) => {
                        const [x, y, z] = a.position
                        const [u, v, w] = b.position
                        const d = Math.hypot(x - u, y - v, z - w)
                        return t().search.apart(a.name, b.name, +d.toFixed(1))
                    }),
                ),
            ),
        )
        .slice(0, MOST_LINKS)
}

const Row: Component<{ seed: number }> = (props) => {
    let row!: HTMLLIElement
    onMount(() => {
        // Only what is looked at.
        const seen = new IntersectionObserver((list) => {
            if (!list.some((e) => e.isIntersecting)) return
            seen.disconnect()
            loadSystems(props.seed)
        })
        seen.observe(row)
        onCleanup(() => seen.disconnect())
    })
    return (
        <li ref={row} classList={{ on: seed() === props.seed }}>
            <button type="button" onClick={() => openFound(props.seed)}>
                <span class="rs-n num">{props.seed}</span>
                <span class="rs-a">
                    <For each={systems[props.seed]?.flat()}>
                        {(star) => <System star={star} />}
                    </For>
                    <Show when={distances(props.seed).length}>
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

export const ResultsPage: Component = () => {
    const [copied, setCopied] = createSignal(false)
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(found().join("\n"))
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
                  ? t().search.full(found().length)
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
                            <button type="button" onClick={copy}>
                                {copied() ? t().search.copied : t().search.copy}
                            </button>
                        </Show>
                        <p>
                            {state()} {t().search.checked(r().next, share())}
                        </p>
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
                                    : t().search.nothing}
                            </p>
                        }
                    >
                        <ul class="rs-l">
                            <For each={found()}>{(n) => <Row seed={n} />}</For>
                        </ul>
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
            <Show when={run()?.next && upToDate() && !searching()}>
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
    const at = createMemo(() => found().indexOf(seed()))
    const go = (by: number) => {
        const n = found()[at() + by]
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
