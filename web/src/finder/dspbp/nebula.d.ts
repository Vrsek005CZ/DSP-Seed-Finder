export interface Nebula {
    ok: boolean
    slow: boolean
    mayAbort: boolean
    onSlow?: () => void
    onLost?: () => void
    setSeed(seed: number): void
    setView(
        cx: number,
        cy: number,
        k: number,
        kRef: number,
        sys: boolean,
        now?: number,
    ): void
    resize(w: number, h: number): void
    setOn(on: boolean): void
}
export function createNebula(box: HTMLElement): Promise<Nebula>
