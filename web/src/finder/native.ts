// The program for Windows shows this page in a window of its own. What needs a
// lot of time is done there by the program itself, see src/program/main.rs.
import type { Folder, SearchAnswer, SearchOrder } from "./core"
import SearchWorker from "./search.worker?worker"

declare global {
    interface Window {
        /** Only the program has it. */
        ipc?: { postMessage(text: string): void }
    }
}
export const inProgram = !!window.ipc

const tell = (message: object) =>
    window.ipc!.postMessage(JSON.stringify(message))

/** What the program says: something about a thread or about a question. */
interface News {
    worker?: number
    answer?: SearchAnswer | null
    id?: number
    /** The answer; before it there may be `done`, how far it is. */
    value?: unknown
    done?: number
}
interface Waiting {
    answer: (value: unknown) => void
    progress?: (done: number) => void
}
let nextId = 0
const waiting = new Map<number, Waiting>()
const threads = new Map<number, ProgramThread>()

if (inProgram) {
    addEventListener("program", (e) => {
        const news = (e as CustomEvent<News>).detail
        if (news.worker !== undefined)
            return threads.get(news.worker)?.hear(news.answer ?? null)
        const { answer, progress } = waiting.get(news.id!) ?? {}
        if (news.done !== undefined) return progress?.(news.done)
        waiting.delete(news.id!)
        answer?.(news.value)
    })
    tell({ type: "hello" })
}

type Question =
    /** Lets the user choose a folder; null = they changed their mind. */
    | { type: "choose" }
    | { type: "look" | "delete"; folder: Folder }
    | { type: "build"; folder: Folder; block: number; threads: number }

export const askProgram = <T>(
    question: Question,
    progress?: (done: number) => void,
) =>
    new Promise<T>((resolve) => {
        const id = nextId++
        waiting.set(id, { answer: resolve as Waiting["answer"], progress })
        tell({ id, ...question })
    })
/** Ends "build". */
export const stopProgram = () => tell({ type: "stop" })

// ---------- threads ----------

/** What the search needs of a worker. */
export interface SearchThread {
    postMessage(order: SearchOrder): void
    terminate(): void
    onmessage: ((e: MessageEvent<SearchAnswer | null>) => void) | null
    onerror: ((e: ErrorEvent) => void) | null
}

/** A thread of the program that is used like a worker. */
class ProgramThread implements SearchThread {
    onmessage: SearchThread["onmessage"] = null
    /** Never happens: all problems are said by an empty answer. */
    onerror: SearchThread["onerror"] = null
    private id = nextId++

    constructor() {
        threads.set(this.id, this)
    }
    hear(data: SearchAnswer | null) {
        this.onmessage?.(new MessageEvent("message", { data }))
    }
    postMessage(order: SearchOrder) {
        tell({ type: "order", worker: this.id, order })
    }
    terminate() {
        threads.delete(this.id)
        tell({ type: "end", worker: this.id })
    }
}

export const startThread = (): SearchThread =>
    inProgram ? new ProgramThread() : new SearchWorker()
