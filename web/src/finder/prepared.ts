// Answers that are prepared in advance and kept in files, one for each block of
// seeds. A search for something rare is much faster with them.
import { batch, createSignal } from "solid-js"
import { BLOCK, BLOCKS, FILE_BYTES, Folder, Outcome } from "./core"
import { canKeep, keeper, nameOf } from "./keeper"
import { inProgram } from "./native"

export const ALL_BYTES = BLOCKS * FILE_BYTES

export type Place =
    /** No folder has been chosen. */
    | "none"
    /** The browser has to ask before the page can use the folder again. */
    | "locked"
    /** It is not there; its disk may be disconnected. */
    | "gone"
    | "open"
const [place, setPlace] = createSignal<Place>("none")
const [folder, setFolderOnly] = createSignal<Folder | null>(null)
/** For each file whether it is finished. */
const [ready, setReady] = createSignal<boolean[]>([])
const [building, setBuilding] = createSignal(false)
/** What stopped the preparing; "refused" = the page may not write there. */
const [trouble, setTrouble] = createSignal<
    Exclude<Outcome, "done" | "stopped"> | "refused" | null
>(null)
export { place, folder, ready, building, trouble }

export const folderName = () => {
    const f = folder()
    return f ? nameOf(f) : ""
}
export const readyCount = () => ready().filter(Boolean).length
export const isComplete = () => readyCount() === BLOCKS
export const missingBytes = () => (BLOCKS - readyCount()) * FILE_BYTES

/** A file could not be read; it is no longer there. */
export const lose = (block: number) =>
    setReady((all) => all.map((good, i) => good && i !== block))

// ---------- the folder ----------

const setFolder = (f: Folder | null) =>
    batch(() => {
        setFolderOnly(() => f)
        setReady([])
        setTrouble(null)
        setPlace("none")
    })

/** Finds out which files are there; returns bytes that still fit there. */
export async function look(): Promise<number | null> {
    const f = folder()
    if (!f) return null
    const content = await keeper.look(f)
    if (folder() !== f) return null
    batch(() => {
        setPlace(content?.found ? "open" : "gone")
        setReady(
            Array.from(
                { length: BLOCKS },
                (_, block) => !!content?.ready.includes(block),
            ),
        )
    })
    return content?.free ?? null
}

/** After a click: lets the page read the folder that it remembers. */
export async function unlock() {
    const f = folder()
    if (f && (await keeper.allowed(f, false, true))) await look()
}

/** After a click. false = the user changed their mind. */
export async function chooseFolder(): Promise<boolean> {
    const f = await keeper.choose()
    if (!f) return false
    stopBuilding()
    setFolder(f)
    void keeper.remember(f)
    await look()
    return true
}

export async function deleteFiles() {
    const f = folder()
    stopBuilding()
    if (!f || !(await keeper.allowed(f, true, true))) return
    if (await keeper.delete(f)) {
        setFolder(null)
        void keeper.remember(null)
    } else await look()
}

if (canKeep)
    void keeper.remembered().then(async (f) => {
        if (!f || folder()) return
        setFolder(f)
        if (await keeper.allowed(f, false, false)) await look()
        else setPlace("locked")
    })

// ---------- preparing ----------

/** Seeds that are done in the file that is being prepared. */
const [inFile, setInFile] = createSignal(0)
/** Seeds per second; 0 = not known yet. */
const [pace, setPace] = createSignal(0)
export { pace as buildingRate }
/** From 0 to 1. */
export const share = () => (readyCount() + inFile() / BLOCK) / BLOCKS
/** Seconds that it will still take; null = not known yet. */
export const buildingTime = () =>
    pace() ? ((1 - share()) * BLOCKS * BLOCK) / pace() : null

/** The file that a search needs now. */
let wanted = 0
export const want = (block: number) => (wanted = block)
function nextBlock() {
    for (let i = 0; i < BLOCKS; i++) {
        const block = (wanted + i) % BLOCKS
        if (!ready()[block]) return block
    }
    return null
}

let turn = 0
export function stopBuilding() {
    turn++
    keeper.stop()
    batch(() => {
        setBuilding(false)
        setInFile(0)
        setPace(0)
    })
    stayAwake()
}

/** After a click. */
export async function build(threads: () => number) {
    const f = folder()
    if (!f || building()) return
    setTrouble(null)
    if (!(await keeper.allowed(f, true, true))) return setTrouble("refused")
    const free = await look()
    if (place() !== "open" || folder() !== f) return
    if (free !== null && free < missingBytes()) return setTrouble("full")
    const my = ++turn
    setBuilding(true)
    stayAwake()
    /** How much was done at what time, for the last half a minute. */
    let marks: [time: number, seeds: number][] = []
    let before = 0
    const progress = (seeds: number) => {
        if (turn !== my) return
        const now = performance.now()
        if (now - (marks.at(-1)?.[0] ?? 0) < 250 && seeds < BLOCK) return
        marks = marks.filter(([time]) => now - time < 30_000)
        marks.push([now, before + seeds])
        const [time, done] = marks[0]!
        batch(() => {
            setInFile(seeds)
            if (now - time > 1500)
                setPace(((before + seeds - done) / (now - time)) * 1000)
        })
    }
    for (;;) {
        const block = nextBlock()
        if (block === null) break
        const outcome = await keeper.build(f, block, threads(), progress)
        batch(() => {
            // It may have been finished even though it was to be stopped.
            if (outcome === "done" && folder() === f)
                setReady((all) => all.map((good, i) => good || i === block))
            if (turn === my) setInFile(0)
        })
        if (turn !== my) return
        if (outcome !== "done") {
            if (outcome !== "stopped") setTrouble(outcome)
            break
        }
        before += BLOCK
    }
    stopBuilding()
}

// ---------- the computer must not fall asleep meanwhile ----------

let lock: WakeLockSentinel | null = null
/** The program takes care of it by itself. */
async function stayAwake() {
    if (inProgram) return
    try {
        if (!building()) {
            await lock?.release()
            lock = null
        } else if (document.visibilityState === "visible")
            lock = await navigator.wakeLock.request("screen")
    } catch {
        // Then it may fall asleep, and goes on when it wakes up.
    }
}
// A hidden page loses the lock.
document.addEventListener("visibilitychange", () => building() && stayAwake())
