// Small helpers for putting names into sentences.

export const listOr = (names: string[]) => list(names, "or")
export const listAnd = (names: string[]) => list(names, "and")
const list = (names: string[], last: string) =>
    names.length < 2
        ? (names[0] ?? "")
        : `${names.slice(0, -1).join(", ")} ${last} ${names[names.length - 1]}`

/** "Neutron star" inside a sentence; "O star" keeps its letter. */
export const lower = (name: string) =>
    name[1] === " " ? name : name[0]!.toLowerCase() + name.slice(1)
export const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1)

export const withArticle = (s: string) =>
    `${/^[aeio]/i.test(s) || /^[FM] /.test(s) ? "an" : "a"} ${s}`

/** "1 planet", "3 planets" */
export const plural = (n: number, noun: string) =>
    `${n} ${noun}${n === 1 ? "" : "s"}`
