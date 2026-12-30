// The languages of the page. To add one:
// 1. Copy en.ts, for example to zh-CN.ts, change its end to
//    `export const zhCN: Texts = {` and translate it. TypeScript reports
//    everything that is missing.
// 2. Add it to LANGUAGES. It is downloaded only by those who use it, and the
//    choice of language appears in the top bar once there are two.
import { createSignal } from "solid-js"
import { Texts, en } from "./en"

export interface Language {
    /** As in the lang attribute; browsers pick the right font by it. */
    code: string
    /** In the language itself. */
    name: string
    load: () => Promise<Texts>
}
export const LANGUAGES: Language[] = [
    { code: "en", name: "English", load: () => Promise.resolve(en) },
]

const STORAGE_KEY = "dsp-seed-finder-language"

const [current, setCurrent] = createSignal({ code: "en", texts: en })
/** The texts in the current language. */
export const t = () => current().texts
export const language = () => current().code

let latest = ""
async function show(code: string) {
    latest = code
    const texts = await LANGUAGES.find((l) => l.code === code)!.load()
    // Something else was chosen in the meantime.
    if (latest !== code) return
    setCurrent({ code, texts })
    document.documentElement.lang = code
    document.title = texts.app
}

/** What was chosen last time, or else what the browser prefers. */
function preferred(): string {
    let saved: string | null = null
    try {
        saved = localStorage.getItem(STORAGE_KEY)
    } catch {
        // Blocked storage: go by the browser.
    }
    const base = (code: string) => code.split("-")[0]
    for (const want of [saved, ...navigator.languages]) {
        if (!want) continue
        const found =
            LANGUAGES.find((l) => l.code === want) ??
            LANGUAGES.find((l) => base(l.code) === base(want))
        if (found) return found.code
    }
    return "en"
}
/** Before the page is drawn; it stays in English if the texts do not load. */
export const startLanguage = () => show(preferred()).catch(() => {})

export async function chooseLanguage(code: string) {
    try {
        await show(code)
        localStorage.setItem(STORAGE_KEY, code)
    } catch {
        // Not loaded or not remembered; the page still works.
    }
}
