// What the page remembers in the browser.
export const read = (key: string): unknown => {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "null")
    } catch {
        return null
    }
}
export function write(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value))
    } catch {
        // It works, only nothing is remembered.
    }
}
