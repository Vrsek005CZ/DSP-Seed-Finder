// Where files with prepared answers are and who makes them: this page in a
// browser, or the program for Windows.
import { makeAskerOf } from "./asker"
import { BLOCK, FileQuestion, Folder, FolderContent, Outcome } from "./core"
import FilesWorker from "./files.worker?worker"
import { askProgram, inProgram, stopProgram } from "./native"

export interface Keeper {
    /** The folder from the last time. */
    remembered(): Promise<Folder | null>
    remember(folder: Folder | null): Promise<void>
    /** Lets the user choose; null = they changed their mind. */
    choose(): Promise<Folder | null>
    /** May the files be read, or also written? The user can be asked only after
     *  a click. */
    allowed(folder: Folder, write: boolean, ask: boolean): Promise<boolean>
    /** null = it did not work. */
    look(folder: Folder): Promise<FolderContent | null>
    /** Prepares one file; `progress` is told how many of its seeds are done. */
    build(
        folder: Folder,
        block: number,
        threads: number,
        progress: (seeds: number) => void,
    ): Promise<Outcome>
    /** Nothing is being prepared any more. */
    stop(): void
    /** Is everything gone? */
    delete(folder: Folder): Promise<boolean>
}

export const nameOf = (folder: Folder) =>
    typeof folder === "string" ? folder : folder.name

// ---------- the program ----------

const PATH_KEY = "dsp-seed-finder-folder"

const program: Keeper = {
    async remembered() {
        return localStorage.getItem(PATH_KEY)
    },
    async remember(folder) {
        if (folder) localStorage.setItem(PATH_KEY, folder as string)
        else localStorage.removeItem(PATH_KEY)
    },
    choose: () => askProgram({ type: "choose" }),
    async allowed() {
        return true
    },
    look: (folder) => askProgram({ type: "look", folder }),
    build: (folder, block, threads, progress) =>
        askProgram({ type: "build", folder, block, threads }, progress),
    stop: stopProgram,
    delete: (folder) => askProgram({ type: "delete", folder }),
}

// ---------- a browser ----------

// Only Chrome, Edge and the like let a page work in a folder.
interface Permission {
    mode: "read" | "readwrite"
}
declare global {
    interface Window {
        showDirectoryPicker?(
            options: Permission & { id: string },
        ): Promise<FileSystemDirectoryHandle>
    }
    interface FileSystemHandle {
        queryPermission(p: Permission): Promise<PermissionState>
        requestPermission(p: Permission): Promise<PermissionState>
        remove?(): Promise<void>
    }
}

/** The files have a folder of their own inside of the chosen one. */
const FOLDER = "DSP Seed Finder data"
/** Seeds that a worker prepares at once. */
const PIECE = 1000

/** Handles of folders can be kept only in a database. */
async function database(
    mode: IDBTransactionMode,
    use: (store: IDBObjectStore) => IDBRequest,
) {
    const done = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        })
    const opening = indexedDB.open("dsp-seed-finder", 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore("folders")
    const db = await done(opening)
    try {
        return await done(
            use(db.transaction("folders", mode).objectStore("folders")),
        )
    } finally {
        db.close()
    }
}

const startFiles = () => makeAskerOf<FileQuestion>(() => new FilesWorker())
const files = startFiles()
/** Workers that prepare answers. */
let crew: (typeof files)[] = []
let turn = 0
const handle = (folder: Folder) => folder as FileSystemDirectoryHandle

const browser: Keeper = {
    remembered: () =>
        database("readonly", (all) => all.get("prepared"))
            .then((folder: Folder | undefined) => folder ?? null)
            .catch(() => null),
    async remember(folder) {
        // Without a database it is only forgotten.
        await database("readwrite", (all) =>
            folder ? all.put(folder, "prepared") : all.delete("prepared"),
        ).catch(() => {})
    },
    async choose() {
        let folder
        try {
            folder = await window.showDirectoryPicker!({
                mode: "readwrite",
                id: "dsp-seed-finder",
            })
        } catch {
            return null
        }
        if (folder.name === FOLDER) return folder
        // It may also be a renamed folder with the files.
        const inside = await files<FolderContent>({ type: "look", folder })
        if (inside?.ready.length) return folder
        return folder.getDirectoryHandle(FOLDER, { create: true })
    },
    async allowed(folder, write, ask) {
        const how: Permission = { mode: write ? "readwrite" : "read" }
        try {
            let answer = await handle(folder).queryPermission(how)
            if (answer === "prompt" && ask)
                answer = await handle(folder).requestPermission(how)
            return answer === "granted"
        } catch {
            return false
        }
    },
    look: (folder) => files({ type: "look", folder: handle(folder) }),
    async build(folder, block, threads, progress) {
        const my = ++turn
        while (crew.length < threads) crew.push(startFiles())
        for (const extra of crew.splice(threads)) extra.end()
        void files({ type: "begin", block })
        let next = block * BLOCK
        const end = next + BLOCK
        let done = 0
        const work = async (ask: typeof files) => {
            while (next < end) {
                const first = next
                next += PIECE
                const piece = await ask<Uint8Array<ArrayBuffer>>({
                    type: "prepare",
                    first,
                    count: PIECE,
                })
                if (turn !== my) return
                if (!piece) throw new Error()
                void files({ type: "put", first, piece }, [piece.buffer])
                done += PIECE
                progress(done)
            }
        }
        try {
            await Promise.all(crew.map(work))
        } catch {
            return "failed"
        }
        if (turn !== my) return "stopped"
        const outcome = await files<Outcome>({
            type: "write",
            block,
            folder: handle(folder),
        })
        return outcome ?? "failed"
    },
    stop() {
        turn++
        for (const ask of crew) ask.end()
        crew = []
    },
    async delete(folder) {
        const gone = await files<boolean>({
            type: "delete",
            folder: handle(folder),
        })
        // The folder goes too, unless there is something else in it.
        if (folder && handle(folder).name === FOLDER)
            await handle(folder)
                .remove?.()
                .catch(() => {})
        return !!gone
    },
}

export const keeper = inProgram ? program : browser
export const canKeep = inProgram || !!window.showDirectoryPicker
