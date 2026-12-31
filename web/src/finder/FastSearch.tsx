// Preparing answers for fast searches; on the right of the results.
import { Component, Show } from "solid-js"
import { Head, Menu } from "./controls"
import { isPreparedFor } from "./core"
import { canKeep } from "./keeper"
import { t } from "./lang"
import {
    ALL_BYTES,
    build,
    building,
    buildingTime,
    chooseFolder,
    deleteFiles,
    folderName,
    isComplete,
    look,
    missingBytes,
    place,
    readyCount,
    share,
    stopBuilding,
    trouble,
    unlock,
} from "./prepared"
import { query, threads } from "./search"

const start = () => build(threads)

/** How it is with the files. */
function text() {
    const say = t().fast
    switch (place()) {
        case "none":
            return canKeep ? say.price(ALL_BYTES) : say.unable
        case "locked":
            return say.locked(folderName())
        case "gone":
            return say.gone(folderName())
        case "open":
            if (building()) return say.building(buildingTime())
            return isComplete()
                ? say.complete(ALL_BYTES, folderName())
                : say.partly(folderName())
    }
}
/** What can be done about it. */
function action(): [name: string, act: () => unknown] | null {
    const say = t().fast
    switch (place()) {
        case "none":
            return [
                say.choose,
                async () => (await chooseFolder()) && !isComplete() && start(),
            ]
        case "locked":
            return [say.allow, unlock]
        case "gone":
            return [say.lookAgain, look]
        case "open":
            if (building()) return [say.stop, stopBuilding]
            return isComplete() ? null : [say.goOn, start]
    }
}

const Delete: Component = () => (
    <Menu dialog class="sv" button={t().fast.delete}>
        {(close) => (
            <form
                onSubmit={(e) => {
                    e.preventDefault()
                    close()
                    void deleteFiles()
                }}
            >
                <p>{t().fast.deleteNote(ALL_BYTES - missingBytes())}</p>
                <button type="submit" class="go">
                    {t().fast.delete}
                </button>
            </form>
        )}
    </Menu>
)

export const FastSearch: Component = () => {
    const isHere = () => place() === "open"
    const notNow = () => !!readyCount() && !isPreparedFor(query().game)
    return (
        <section class="fs">
            <Head title={t().fast.title}>
                <Show when={isHere()}>{t().fast.share(share() * 100)}</Show>
            </Head>
            <Show when={isHere() && !isComplete()}>
                <div class="sr-bar" aria-hidden="true">
                    <i style={{ width: `${share() * 100}%` }} />
                </div>
            </Show>
            <Show when={place() === "none"}>
                <p class="fx-hint">{t().fast.what}</p>
            </Show>
            <p class="fx-hint">{text()}</p>
            <Show when={trouble()}>
                {(why) => (
                    <p class="fx-hint bad" role="alert">
                        {t().fast.trouble[why()](missingBytes())}
                    </p>
                )}
            </Show>
            <Show when={notNow()}>
                <p class="fx-hint bad">{t().fast.notNow}</p>
            </Show>
            <Show when={canKeep}>
                <div class="fs-b">
                    <Show when={action()}>
                        {(a) => (
                            <button
                                type="button"
                                class="go"
                                onClick={() => void a()[1]()}
                            >
                                {a()[0]}
                            </button>
                        )}
                    </Show>
                    <Show when={place() !== "none" && !building()}>
                        <button
                            type="button"
                            onClick={() => void chooseFolder()}
                        >
                            {t().fast.otherFolder}
                        </button>
                        <Show when={readyCount()}>
                            <Delete />
                        </Show>
                    </Show>
                </div>
            </Show>
        </section>
    )
}
