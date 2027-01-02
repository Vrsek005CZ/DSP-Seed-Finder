// What an average system has, which everything in the results is compared with.
import { Component, For, Show } from "solid-js"
import {
    Group,
    TABLE,
    average,
    averageWhereItIs,
    piecesOf,
    rarity,
    shareOf,
} from "./average"
import { Head } from "./controls"
import { amountText } from "./galaxy"
import { RESOURCES, ResourceKey, resourceInfo } from "./game"
import { t } from "./lang"
import { INFINITE, state } from "./model"

const amount = (key: ResourceKey, n: number) => {
    const short = +n.toPrecision(3)
    return resourceInfo(key).unit
        ? amountText([key, short], state.resources === INFINITE)
        : t().averages.planets(short)
}
/** Oceans are counted in another way, so each of their numbers says what it is. */
function tips(key: ResourceKey) {
    if (resourceInfo(key).unit) return {}
    const name = t().resources[key]
    return {
        average: t().averages.ocean.average(name, average(key, 1) * 100),
        where: t().averages.ocean.where(
            name,
            +averageWhereItIs(key, 1).toPrecision(3),
        ),
        share: t().averages.ocean.share(name, shareOf(key) * 100),
    }
}

/** A number, and how much of the whole it is. */
const Share: Component<{
    text: string
    part: number
    scarce?: boolean
    tip?: string
}> = (props) => (
    <td data-tip={props.tip}>
        <div class="av-b" classList={{ scarce: props.scarce }}>
            <b class="num">{props.text}</b>
            <i aria-hidden="true">
                <i style={{ width: `${props.part * 100}%` }} />
            </i>
        </div>
    </td>
)

const Row: Component<{ of: ResourceKey }> = (props) => {
    const rare = () => rarity(props.of, state.resources)
    /** Every ten times rarer makes the bar longer by the same piece. */
    const length = (n: number) => Math.log(n)
    const most = () =>
        Math.max(...RESOURCES.map((r) => rarity(r.key, state.resources) ?? 1))
    return (
        <tr>
            <th scope="row">
                <span>
                    <img src={resourceInfo(props.of).icon} alt="" />
                    {t().resources[props.of]}
                </span>
            </th>
            <td class="num" data-tip={tips(props.of).average}>
                {amount(props.of, average(props.of, state.resources))}
            </td>
            <td class="num" data-tip={tips(props.of).where}>
                {amount(props.of, averageWhereItIs(props.of, state.resources))}
            </td>
            <Share
                text={t().averages.share(shareOf(props.of) * 100)}
                part={shareOf(props.of)}
                tip={tips(props.of).share}
            />
            <Show when={rare()} fallback={<td>–</td>}>
                {(n) => (
                    <Share
                        scarce
                        text={t().averages.times(n())}
                        part={length(n()) / length(most())}
                    />
                )}
            </Show>
        </tr>
    )
}

const Total: Component<{ of: Group }> = (props) => {
    const text = () =>
        amount(
            props.of === "gases" ? "GasHydrogen" : "Iron",
            piecesOf(props.of, (key) => average(key, state.resources)),
        )
    return (
        <td
            class="num"
            data-tip={
                props.of === "ores" ? t().compare.withoutOil(text()) : undefined
            }
        >
            {text()}
        </td>
    )
}

export const AveragesPage: Component = () => (
    <div class="fx-scroll av">
        <div class="ed-top">
            <h1>{t().averages.title}</h1>
        </div>
        <p class="fx-hint">
            {t().averages.setting(
                state.resources === INFINITE ? null : state.resources,
            )}
        </p>
        <table>
            <thead>
                <tr>
                    <th scope="col">{t().averages.resource}</th>
                    <For
                        each={
                            ["average", "where", "systems", "rarity"] as const
                        }
                    >
                        {(name) => (
                            <th scope="col">
                                <span data-tip={t().averages.help[name]}>
                                    {t().averages[name]}
                                </span>
                            </th>
                        )}
                    </For>
                </tr>
            </thead>
            <For each={TABLE}>
                {({ sum, list }) => (
                    <tbody>
                        <tr class="av-g">
                            <th scope="rowgroup">
                                {sum
                                    ? t().compare.names[sum]
                                    : t().resourceGroups.ocean}
                            </th>
                            <Show
                                when={sum}
                                fallback={
                                    <td colSpan={4} class="av-o">
                                        {t().averages.ocean.what}
                                    </td>
                                }
                            >
                                {(group) => (
                                    <>
                                        <Total of={group()} />
                                        <td colSpan={3} />
                                    </>
                                )}
                            </Show>
                        </tr>
                        <For each={list}>{(r) => <Row of={r.key} />}</For>
                    </tbody>
                )}
            </For>
        </table>
    </div>
)

export const AveragesHelp: Component = () => (
    <>
        <For each={["average", "where", "systems", "rarity"] as const}>
            {(name) => (
                <>
                    <Head title={t().averages[name]} />
                    <p class="fx-hint">{t().averages.help[name]}</p>
                </>
            )}
        </For>
        <Head title={t().averages.fromTitle} />
        <p class="fx-hint">{t().averages.from}</p>
    </>
)
