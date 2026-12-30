// Helpers that do not depend on the language.
import type { ResourceInfo } from "../game"
import type { Amounts } from "./types"

export function writeAmount(
    n: number,
    unit: ResourceInfo["unit"],
    { steps, perSecond }: Amounts,
): string {
    if (unit === "/s") return `${+n.toFixed(n < 1 ? 3 : 2)}${perSecond}`
    const step = steps.find(([from]) => n >= from)
    return step ? `${+(n / step[0]).toFixed(step[2])}${step[1]}` : String(n)
}

/** Reads "1.5M", "800k", "2 000 000" or "0,5" and what the language itself
 *  writes; null if it is not a number. */
export function readAmount(
    text: string,
    { steps, perSecond }: Amounts,
): number | null {
    // Asian keyboards can type wide digits; this makes them ordinary ones.
    const plain = text
        .normalize("NFKC")
        .replace(/\s/g, "")
        .replace(",", ".")
        .toLowerCase()
    const m = /^([\d.]+)(.*)$/.exec(plain)
    if (!m) return null
    let sign = m[2]!
    for (const end of ["/s", perSecond.toLowerCase()])
        if (sign.endsWith(end)) sign = sign.slice(0, -end.length)
    const known = [...steps, [1e3, "k"], [1e6, "m"], [1e9, "b"]] as const
    const by = sign ? known.find((s) => s[1].toLowerCase() === sign)?.[0] : 1
    const n = Number(m[1])
    return by && Number.isFinite(n) ? n * by : null
}

/** Says the same thing only once: "a gas giant (2×)" */
export const eachOnce = (texts: string[]) =>
    [...new Set(texts)].map((text) => {
        const n = texts.filter((t) => t === text).length
        return n > 1 ? `${text} (${n}×)` : text
    })
