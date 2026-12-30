export interface PlanetLook {
    kind: number
    c0: number[]
    c1: number[]
    seed: number
}
export function planetLook(p: {
    theme: number
    base: string
    feat?: string
}): PlanetLook
export interface Real {
    ok: boolean
    on: boolean
    onLost?: () => void
    setOn(on: boolean): void
    resize(w: number, h: number): void
    begin(): boolean
    star(
        x: number,
        y: number,
        r: number,
        kind: string,
        color: string,
        alpha?: number,
        lum?: number,
        tw?: number,
    ): void
    sun(x: number, y: number, r: number, kind: string, color: string): void
    planet(
        x: number,
        y: number,
        r: number,
        look: PlanetLook,
        lx: number,
        ly: number,
        spin?: number,
        lay?: boolean,
    ): void
}
export function createReal(box: HTMLElement, after: Element): Real
