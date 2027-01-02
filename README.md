# DSP Seed Finder

Finds seeds for Dyson Sphere Program. You put together cards of the star systems that you want, and it looks for galaxies that have all of them, among all 100 million seeds.

It is a fork of [DoubleUTH/DSP-Seed-Finder](https://github.com/DoubleUTH/DSP-Seed-Finder) with its fast core, and with the look and the star map of [dspbp.com](https://dspbp.com) ([zoujack018/dsp-handcraft](https://github.com/zoujack018/dsp-handcraft)). It is not official and not affiliated with the developers of the game.

## What it does

- **Systems**: a card says what a system must have: kind of star, distance from the start and from the systems on other cards, amounts of resources, number of planets, and for single planets and moons their type and resources. What the game cannot generate is locked and says why.
- **Results**: how rare the cards are, how long the search takes, and what has been found. A search can be stopped at any time and goes on later from the same place. It can go through all seeds or only a range of them, such as 200000 to 400000. Every found system can show its resources, star and planets, and the results can be sorted by any of it, or by all resources together, where rarer ones count more. What was found can be saved with its cards, and exported as a file for this page or as a table for a spreadsheet.
- **Galaxy**: map of any seed. A click on a star shows its planets and all resources, a double click opens the system.
- **Saved**: cards, whole requests and results of searches can be saved, exported and imported.
- **Averages**: what an average system has of each resource, how many systems have it, and how rare it is.

Ctrl and the mouse wheel change the size of the middle of the page.

Amounts of resources are the real ones, not estimates. Everything runs on your computer and nothing is sent anywhere.

## Program for Windows

`DSP-Seed-Finder.exe` is one file that needs no installation. It is the same page in its own window, but it searches directly on the processor, without a browser. It needs WebView2, which is a part of Windows 11 and of most installations of Windows 10.

The program is not signed, so Windows may warn before it starts for the first time: *More info*, then *Run anyway*.

## Fast search

The answers to the most common questions can be prepared in advance and kept on the disk. Searches for something rare are then many times faster. It is in *Results* on the right, under *Fast search*.

- It is only for galaxies with 64 stars and 1× resources; others are searched as usual.
- The files need 10.8 GB in a folder that you choose.
- They take about 25 minutes to prepare in the program on a laptop with 24 threads. You can stop at any time and go on later, and what is ready is already used.
- On a page in a browser it works in Chrome and Edge, which can write to a folder.

A rare request that takes 7 to 10 minutes without the files takes an estimated 6 to 18 seconds with them, on the same laptop.

## Build it

You need [Node.js](https://nodejs.org) and [Rust](https://rustup.rs), on Windows with the C++ build tools that Rust asks for.

**Program:** run `build.bat`. It creates `release\DSP-Seed-Finder.exe` and `release\LICENSES.txt`. If you offer the program for download, add both files.

**Page:**

```shell
cargo install wasm-pack
npm install
npm run build   # into dist/
npm run dev     # for development, after npm run build:browser
```

**Tests of the core:** `cargo test --release`, with `-- --ignored` the long ones.

## Licence

GPL-3.0 as a whole; the parts and their origin are in [NOTICE.md](NOTICE.md).
