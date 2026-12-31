//! What the web page calls.
use crate::data::game_desc::GameDesc;
use crate::finder::Finder;
use crate::index::{self, Block};
use crate::transform_rules::transform_rules;
use crate::worldgen::galaxy_gen::{create_galaxy, find_stars};
use serde::Serialize;
use std::cell::Cell;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::spawn_local;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = worldgen)]
    async fn found(value: JsValue) -> JsValue;
}

#[wasm_bindgen]
#[allow(non_snake_case)]
pub fn generate(seed: JsValue, gameDesc: JsValue) -> Result<JsValue, serde_wasm_bindgen::Error> {
    let seed: i32 = serde_wasm_bindgen::from_value(seed)?;
    let game_desc: GameDesc = serde_wasm_bindgen::from_value(gameDesc)?;
    let habitable_count = Cell::new(0_i32);
    let galaxy = create_galaxy(seed, &game_desc, &habitable_count);
    galaxy.serialize(&serde_wasm_bindgen::Serializer::json_compatible())
}

/// Only some stars of a galaxy, the lowest index first: the veins of all planets
/// would take much longer.
#[wasm_bindgen(js_name = generateStars)]
#[allow(non_snake_case)]
pub fn generate_stars(
    seed: i32,
    gameDesc: JsValue,
    stars: Vec<usize>,
) -> Result<JsValue, serde_wasm_bindgen::Error> {
    let game_desc: GameDesc = serde_wasm_bindgen::from_value(gameDesc)?;
    let habitable_count = Cell::new(0_i32);
    let galaxy = create_galaxy(seed, &game_desc, &habitable_count);
    // The stars must not move in memory: their planets point at them.
    let some: Vec<_> = galaxy
        .stars
        .iter()
        .filter(|s| stars.contains(&s.star.index))
        .collect();
    some.serialize(&serde_wasm_bindgen::Serializer::json_compatible())
}

#[wasm_bindgen]
#[allow(non_snake_case)]
pub fn searchStar(
    seed: JsValue,
    gameDesc: JsValue,
    rule: JsValue,
) -> Result<JsValue, serde_wasm_bindgen::Error> {
    let seed: i32 = serde_wasm_bindgen::from_value(seed)?;
    let game_desc: GameDesc = serde_wasm_bindgen::from_value(gameDesc)?;
    let rule = serde_wasm_bindgen::from_value(rule).unwrap();
    let transformed = transform_rules(rule);
    let star_indexes = find_stars(seed, &game_desc, &transformed);
    let indexes: Vec<u8> = (0..64)
        .filter(|&i| (star_indexes & (1_u64 << i)) != 0)
        .collect();
    serde_wasm_bindgen::to_value(&indexes)
}

/// See finder.rs.
#[wasm_bindgen]
pub struct SystemFinder(Finder);

#[wasm_bindgen]
impl SystemFinder {
    #[wasm_bindgen(constructor)]
    #[allow(non_snake_case)]
    pub fn new(
        gameDesc: JsValue,
        cards: JsValue,
    ) -> Result<SystemFinder, serde_wasm_bindgen::Error> {
        Ok(Self(Finder::new(
            serde_wasm_bindgen::from_value(gameDesc)?,
            serde_wasm_bindgen::from_value(cards)?,
        )))
    }

    pub fn search(&self, first: usize, count: usize) -> Vec<i32> {
        self.0.search(first, count, || true)
    }

    /// Places and lengths, one after another.
    pub fn parts(&self, first: usize, count: usize) -> Vec<usize> {
        self.0
            .parts(first, count)
            .into_iter()
            .flat_map(|(at, length)| [at, length])
            .collect()
    }
    #[wasm_bindgen(js_name = searchPrepared)]
    pub fn search_prepared(&self, first: usize, count: usize, data: &[u8]) -> Vec<i32> {
        self.0.search_prepared(first, count, data, || true)
    }

    pub fn matches(&self, seed: i32) -> Result<JsValue, serde_wasm_bindgen::Error> {
        serde_wasm_bindgen::to_value(&self.0.matches(seed))
    }
}

#[wasm_bindgen]
#[allow(non_snake_case)]
pub fn findStars(gameDesc: JsValue, rule: JsValue, seeds: JsValue) {
    spawn_local(async {
        let game_desc: GameDesc = serde_wasm_bindgen::from_value(gameDesc).unwrap();
        let mut seeds: Vec<i32> = serde_wasm_bindgen::from_value(seeds).unwrap();
        let rule = serde_wasm_bindgen::from_value(rule).unwrap();
        let transformed = transform_rules(rule);
        loop {
            let mut results: Vec<i32> = vec![];
            for seed in seeds {
                let star_indexes = find_stars(seed, &game_desc, &transformed);
                if star_indexes != 0 {
                    results.push(seed);
                }
            }
            let result = serde_wasm_bindgen::to_value(&results).unwrap();
            let next_batch: JsValue = found(result).await;
            let next_seeds: Result<Vec<i32>, serde_wasm_bindgen::Error> =
                serde_wasm_bindgen::from_value(next_batch);
            match next_seeds {
                Ok(f) => {
                    seeds = f;
                }
                Err(_) => {
                    break;
                }
            }
        }
    })
}

// ---------- files with prepared answers, see index.rs ----------

#[wasm_bindgen(js_name = fileName)]
pub fn file_name(block: usize) -> String {
    index::file_name(block)
}
#[wasm_bindgen(js_name = fileSize)]
pub fn file_size() -> usize {
    index::file_size()
}
/// A good file begins and ends with this.
#[wasm_bindgen(js_name = fileMark)]
pub fn file_mark(block: usize) -> Vec<u8> {
    index::mark(block).to_vec()
}
/// Answers about some seeds of a block.
#[wasm_bindgen]
pub fn prepare(first: usize, count: usize) -> Vec<u8> {
    index::prepare(first, count)
}

/// A file while it is being put together.
#[wasm_bindgen]
pub struct PreparedBlock(Block);

#[wasm_bindgen]
impl PreparedBlock {
    #[wasm_bindgen(constructor)]
    pub fn new(block: usize) -> Self {
        Self(Block::new(block))
    }
    /// Adds what `prepare` returned for these seeds.
    pub fn put(&mut self, first: usize, piece: &[u8]) {
        self.0.put(first, piece)
    }
    pub fn bytes(&self) -> Vec<u8> {
        self.0.bytes().to_vec()
    }
}
