// Prepares answers and keeps files with them in a folder that the user has
// chosen; what is in the files says src/index.rs. In the program for Windows
// src/program/files.rs does the same.
import init, {
    PreparedBlock,
    fileMark,
    fileName,
    fileSize,
    prepare,
} from "worldgen-wasm"
import { BLOCKS, FileQuestion, FolderContent, Outcome } from "./core"

const all = Array.from({ length: BLOCKS }, (_, block) => block)
/** The one that is being put together. */
let made: PreparedBlock | null = null

async function isFinished(folder: FileSystemDirectoryHandle, block: number) {
    try {
        const handle = await folder.getFileHandle(fileName(block))
        const file = await handle.getFile()
        if (file.size !== fileSize()) return false
        const mark = fileMark(block)
        for (const at of [0, file.size - mark.length]) {
            const part = file.slice(at, at + mark.length)
            const found = new Uint8Array(await part.arrayBuffer())
            if (!mark.every((byte, i) => byte === found[i])) return false
        }
        return true
    } catch {
        return false
    }
}

async function look(folder: FileSystemDirectoryHandle): Promise<FolderContent> {
    const finished = await Promise.all(all.map((n) => isFinished(folder, n)))
    let found = true
    try {
        await folder.keys().next()
    } catch {
        found = false
    }
    return { found, ready: all.filter((n) => finished[n]), free: null }
}

async function write(
    folder: FileSystemDirectoryHandle,
    block: number,
): Promise<Outcome> {
    const name = fileName(block)
    let out: FileSystemWritableFileStream | null = null
    try {
        const handle = await folder.getFileHandle(name, { create: true })
        // The file changes only at the end, all at once.
        out = await handle.createWritable()
        await out.write(made!.bytes() as Uint8Array<ArrayBuffer>)
        await out.close()
        return "done"
    } catch (e) {
        await out?.abort().catch(() => {})
        await folder.removeEntry(name).catch(() => {})
        const full =
            e instanceof DOMException && e.name === "QuotaExceededError"
        return full ? "full" : "failed"
    }
}

/** Deletes only what was made here. Is all of it gone? */
async function remove(folder: FileSystemDirectoryHandle): Promise<boolean> {
    let gone = true
    for (const block of all)
        await folder.removeEntry(fileName(block)).catch((e) => {
            gone &&= e instanceof DOMException && e.name === "NotFoundError"
        })
    return gone
}

async function work(question: FileQuestion): Promise<unknown> {
    switch (question.type) {
        case "prepare":
            return prepare(question.first, question.count)
        case "begin":
            made?.free()
            made = new PreparedBlock(question.block)
            return true
        case "put":
            made!.put(question.first, question.piece)
            return true
        case "write":
            return write(question.folder, question.block)
        case "look":
            return look(question.folder)
        case "delete":
            return remove(question.folder)
    }
}

let queue: Promise<unknown> = init()

self.onmessage = (e: MessageEvent<FileQuestion & { id: number }>) => {
    const { id, ...question } = e.data
    queue = queue
        .then(() => work(question))
        .catch(() => null)
        .then((value) => {
            const transfer = value instanceof Uint8Array ? [value.buffer] : []
            self.postMessage({ id, value }, { transfer })
        })
}
