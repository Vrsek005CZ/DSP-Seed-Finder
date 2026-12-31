// A range of seeds, and what was found in it.
import { MAX_SEED, readSeed } from "./galaxy"
import { parseAmount, raw, rawList } from "./model"

export interface SeedRange {
    first: number
    /** It belongs to the range too. */
    last: number
}
export interface Finds extends SeedRange {
    /** All seeds of the range before this one have been checked. */
    next: number
    /** Seeds that have everything, the lowest first. */
    found: number[]
}

/** More finds than this cannot be kept. */
export const MOST_FOUND = 100_000
export const EVERY_SEED: SeedRange = { first: 0, last: MAX_SEED }
/** For texts: null = all seeds. */
export const rangeOrAll = ({ first, last }: SeedRange): SeedRange | null =>
    first === 0 && last === MAX_SEED ? null : { first, last }
export const seedsIn = (r: SeedRange) => r.last - r.first + 1
/** Percent of the range that has been checked. */
export const shareOf = (r: Omit<Finds, "found">) =>
    ((r.next - r.first) / seedsIn(r)) * 100

const isSeed = (n: unknown): n is number =>
    Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_SEED
/** What was saved before there were ranges is about all seeds. */
export function readRange(x: unknown): SeedRange {
    const { first, last } = raw(x)
    return {
        first: isSeed(first) ? first : EVERY_SEED.first,
        last: isSeed(last) ? last : EVERY_SEED.last,
    }
}
/** null = it does not make sense. */
export function readFinds(x: unknown, most: number): Finds | null {
    const from = raw(x)
    const { first, last } = readRange(from)
    const next = from.next
    if (first > last || (next !== last + 1 && !isSeed(next))) return null
    if (next < first || next > last + 1) return null
    const found = rawList(from.found, most).filter(
        (n): n is number => isSeed(n) && n >= first && n < next,
    )
    const once = [...new Set(found)].sort((a, b) => a - b)
    return { first, last, next, found: once }
}

/** Reads "200000", "200 000", "200,000", "200.000" and "200k"; null if it is
 *  not a seed. */
function readOne(text: string): number | null {
    const plain = text.trim()
    const n = /[a-z]$/i.test(plain)
        ? parseAmount(plain)
        : (readSeed(plain.replace(/\./g, ""))?.seed ?? null)
    return isSeed(n) ? n : null
}
/** Reads what is typed into one of the two fields. Both ends can be written
 *  at once, "200000-400000"; an empty field means that there is no limit. */
export function readTyped(
    text: string,
    end: keyof SeedRange,
): Partial<SeedRange> | null {
    if (!text.trim()) return { [end]: EVERY_SEED[end] }
    const [first, last, ...rest] = text
        .normalize("NFKC")
        .split(/[-–—]/)
        .map(readOne)
    if (first == null || last === null || rest.length) return null
    return last === undefined ? { [end]: first } : { first, last }
}
