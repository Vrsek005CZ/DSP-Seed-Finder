// What a search has found: saved with its cards, opened again and exported.
import { batch } from "solid-js"
import { t } from "./lang"
import {
    SavedSearch,
    download,
    exportSearch,
    freeName,
    library,
    packSetup,
    replaceCards,
    saveEntry,
    searchSavedAs,
    setPage,
    setSearchSavedAs,
    showSetup,
} from "./library"
import { state, systemFacts } from "./model"
import { queryOf } from "./query"
import {
    Attribute,
    STAR_FACTS,
    chosen,
    isCount,
    nameOf,
    ordered,
    showsFacts,
    showsResources,
    textOf,
    valueOfAll,
} from "./compare"
import type { MapStar } from "./galaxy"
import { RESOURCES } from "./game"
import {
    found,
    loadSystems,
    pause,
    putRun,
    range,
    run,
    systems,
    upToDate,
} from "./search"
import { rangeOrAll } from "./seeds"

/** The cards that the finds belong to; null = not known, because the search is
 *  from a version that did not remember them. */
export const setupOfRun = () =>
    run()?.setup ?? (upToDate() ? packSetup(state) : null)
/** Why the finds cannot be saved or exported, or null. */
export const whyNotKept = () => (setupOfRun() ? null : t().search.noCards)

export const nameForSearch = () =>
    searchSavedAs() ||
    freeName(
        t().saved.searchName(
            upToDate() ? state.savedAs : "",
            rangeOrAll(run()!),
        ),
        library().searches,
    )
function entry(name: string): SavedSearch {
    const { first, last, next } = run()!
    return { name, ...setupOfRun()!, first, last, next, found: found() }
}
export function saveSearch(name: string) {
    if (saveEntry("searches", entry(name))) setSearchSavedAs(name)
}

/** Puts back the cards, the range and the finds; the search can go on. */
export function openSearch(s: SavedSearch) {
    pause()
    const before = { run: run(), found: found(), range: range() }
    const name = searchSavedAs()
    const { first, last, next } = s
    replaceCards(
        t().done.opened(s.name, state.cards.length > 0),
        () =>
            batch(() => {
                showSetup(s, "")
                const query = queryOf(state)
                const key = JSON.stringify(query)
                const setup = packSetup(state)
                putRun({
                    run: { first, last, next, query, key, setup },
                    found: s.found,
                    range: { first, last },
                })
                setSearchSavedAs(s.name)
            }),
        () => {
            putRun(before)
            setSearchSavedAs(name)
        },
    )
    setPage("results")
}

// ---------- files ----------

/** A file that can be imported again. */
export const exportFinds = () => exportSearch(entry(nameForSearch()))

/** At most so many distances are written for one galaxy. */
const MOST_LINKS = 4
/** How far from each other the systems are, where the cards ask about it. */
export function distances(seed: number): string[] {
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
/** "O star, 8.2 ly" */
export const aboutFound = (s: MapStar) =>
    s.index
        ? t().search.star(s.kind, +s.distance.toFixed(1))
        : t().left.starting

/** Those that share a title are numbered. */
const numbered = (titles: string[]) =>
    titles.map((title, i) =>
        titles.indexOf(title) === titles.lastIndexOf(title)
            ? title
            : t().card.numbered(
                  title,
                  titles.slice(0, i + 1).filter((o) => o === title).length,
              ),
    )
/** Names of the cards that the finds belong to; none = they are not known. */
export const cardNames = (): string[] =>
    numbered(
        (setupOfRun()?.cards ?? []).map((c) => t().card.title(systemFacts(c))),
    )

/** Can one galaxy have more found systems? */
export const hasSeveral = () =>
    (setupOfRun()?.cards ?? []).reduce((n, c) => n + c.count, 0) !== 1

/** Whole numbers stay numbers. Others get their unit: how a fraction is written
 *  depends on the country, and "1.5" could end up as the first of May. */
const inCell = (a: Attribute, n: number) =>
    !n || isCount(a) ? String(Math.round(n)) : textOf(a, n)

/** A table for a spreadsheet: a galaxy on each line, its systems in columns and
 *  then what is compared, for all of them together. `onShare` is told how many
 *  percent are done. */
export async function exportTable(onShare: (share: number) => void) {
    const { key } = run()!
    const seeds = ordered()
    const name = nameForSearch()
    const titles = numbered(
        setupOfRun()!.cards.flatMap((c) =>
            Array<string>(c.count).fill(
                t().card.title({ ...systemFacts(c), count: 1 }),
            ),
        ),
    )
    const compared = new Set<Attribute>([
        ...chosen(),
        ...(showsFacts() ? STAR_FACTS : []),
        ...(showsResources()
            ? RESOURCES.map((r) => `has:${r.key}` as const)
            : []),
    ])
    const apart = run()!.query.cards.some((c) => c.links)
    const rows = [
        [
            t().search.table.seed,
            ...titles,
            ...(apart ? [t().search.table.distances] : []),
            ...[...compared].map(nameOf),
        ],
    ]
    for (const [i, seed] of seeds.entries()) {
        await loadSystems(seed)
        // Other finds are shown now.
        if (run()?.key !== key) return
        const all = systems[seed]?.flat() ?? []
        rows.push([
            String(seed),
            ...titles.map((_, i) => {
                const s = all[i]
                return s ? t().search.table.system(s.name, aboutFound(s)) : ""
            }),
            ...(apart ? [distances(seed).join("; ")] : []),
            ...[...compared].map((a) => inCell(a, valueOfAll(all, a))),
        ])
        onShare(((i + 1) / seeds.length) * 100)
    }
    // In this encoding Excel knows the letters and the columns in any country;
    // commas would work only in some.
    const text = `\ufeff${rows.map((r) => r.join("\t")).join("\r\n")}\r\n`
    const letters = new Uint16Array(text.length)
    for (let i = 0; i < text.length; i++) letters[i] = text.charCodeAt(i)
    download(`${t().saved.fileSearch(name)}.csv`, letters, "text/csv")
}
