// Collects the licences of everything that is inside the program for Windows
// into target/licences.txt. Run by "npm run build:native".
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const read = (...path) =>
    readFileSync(join(...path), "utf8")
        .replaceAll("\r\n", "\n")
        .trim()
const textsIn = (folder) =>
    readdirSync(folder)
        .filter((f) => /^(licen[cs]e|copying|notice|unlicense)/i.test(f))
        .filter((f) => !/spdx$/i.test(f))
        .map((f) => read(folder, f))

/** Libraries that a build for this target contains. */
function crates(target, ...more) {
    const args = ["metadata", "--format-version", "1", "--locked"]
    const out = execFileSync(
        "cargo",
        [...args, "--filter-platform", target, ...more],
        { maxBuffer: 2 ** 30 },
    )
    const { packages, resolve } = JSON.parse(out)
    const nodes = new Map(resolve.nodes.map((n) => [n.id, n]))
    const inside = new Set([resolve.root])
    for (const id of inside)
        for (const d of nodes.get(id).deps)
            if (d.dep_kinds.some((k) => k.kind === null)) inside.add(d.pkg)
    return packages.filter((p) => inside.has(p.id) && p.id !== resolve.root)
}

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

/** Each text once, with all libraries that it belongs to. */
const byText = new Map()
const add = (name, text) =>
    byText.set(text, (byText.get(text) ?? new Set()).add(name))

for (const p of [
    ...crates("x86_64-pc-windows-msvc", "--features", "program"),
    ...crates("wasm32-unknown-unknown"),
]) {
    const texts = textsIn(dirname(p.manifest_path))
    if (!texts.length && p.license !== "MIT")
        throw new Error(`${p.name} has no text of its licence`)
    if (!texts.length)
        texts.push(
            `MIT License\n\nCopyright (c) the authors of ${p.repository}\n\n${MIT}`,
        )
    for (const text of texts) add(`${p.name} ${p.version} (${p.license})`, text)
}
const solid = join("node_modules", "solid-js")
const { version, license } = JSON.parse(read(solid, "package.json"))
for (const text of textsIn(solid)) add(`solid-js ${version} (${license})`, text)

add("WebView2 loader by Microsoft", read("LICENSES", "WebView2.txt"))

const line = "=".repeat(78)
const parts = [
    `DSP Seed Finder

The source code of this program and how to build it:
https://github.com/Vrsek005CZ/DSP-Seed-Finder

The program is distributed under the GNU General Public License, version 3
only. Its parts, their origin and licences:`,
    read("NOTICE.md"),
    read("LICENSES", "GPL-3.0.txt"),
    `Parts from DoubleUTH/DSP-Seed-Finder:\n\n${read("LICENSE.txt")}`,
    `Libraries inside the program follow. The standard library of Rust is
inside too, under the MIT licence or the Apache License 2.0; its copyright
belongs to The Rust Project Developers.`,
    ...[...byText].map(
        ([text, names]) => `${[...names].join("\n")}\n\n${text}`,
    ),
]
mkdirSync("target", { recursive: true })
writeFileSync(
    join("target", "licences.txt"),
    parts.join(`\n\n${line}\n\n`).replaceAll("\n", "\r\n") + "\r\n",
)
console.log(`target/licences.txt: ${byText.size} licences of libraries`)
