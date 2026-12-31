// One of the threads that look through seeds with the core of DSP Seed Finder.
// In the program for Windows src/program/threads.rs does the same.
import init, { SystemFinder, fileName } from "worldgen-wasm"
import { BLOCK, Folder, SearchAnswer, SearchOrder, SeedOrder } from "./core"

const send = (answer: SearchAnswer | null) => self.postMessage(answer)

let finder: SystemFinder | null = null
let folder: Folder | null = null
/** The last file that was read. */
let open: { block: number; file: File } | null = null

/** Parts of a file with prepared answers, one after another. */
async function read({ first, count }: SeedOrder): Promise<Uint8Array> {
    const block = Math.floor(first / BLOCK)
    if (open?.block !== block) {
        const from = folder as FileSystemDirectoryHandle
        const handle = await from.getFileHandle(fileName(block))
        open = { block, file: await handle.getFile() }
    }
    const { file } = open!
    const parts = finder!.parts(first, count)
    const slices: Blob[] = []
    for (let i = 0; i < parts.length; i += 2)
        slices.push(file.slice(parts[i], parts[i]! + parts[i + 1]!))
    return new Uint8Array(await new Blob(slices).arrayBuffer())
}

async function search(order: SeedOrder): Promise<SearchAnswer> {
    const { first, count, prepared } = order
    const start = performance.now()
    let seeds: ArrayLike<number> = []
    let lost = false
    if (!prepared) seeds = finder!.search(first, count)
    else {
        const data = await read(order).catch(() => null)
        if (data) seeds = finder!.searchPrepared(first, count, data)
        else {
            lost = true
            open = null
        }
    }
    const took = performance.now() - start
    return { first, count, seeds: Array.from(seeds), took, lost }
}

let queue: Promise<unknown> = init()

self.onmessage = (e: MessageEvent<SearchOrder>) => {
    const order = e.data
    queue = queue
        .then(async () => {
            if ("cards" in order)
                finder = new SystemFinder(order.game, order.cards)
            else if ("folder" in order) folder = order.folder
            else send(await search(order))
        })
        .catch(() => send(null))
}
