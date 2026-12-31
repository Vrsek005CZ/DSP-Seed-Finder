//! The search as the threads of the page and of the program for Windows use it.
use crate::data::game_desc::GameDesc;
use crate::index::{Sieve, BLOCK};
use crate::systems::{CardMatch, Query, SystemCard};

/// Looks for galaxies that have all the systems described by cards.
pub struct Finder {
    game: GameDesc,
    query: Query,
    sieve: Sieve,
}

impl Finder {
    pub fn new(game: GameDesc, cards: Vec<SystemCard>) -> Self {
        Self {
            game,
            sieve: Sieve::new(&cards),
            query: Query::new(cards),
        }
    }

    /// Seeds with all the systems among `count` seeds beginning with `first`.
    /// Before each of them `goes_on` can end it.
    pub fn search(&self, first: usize, count: usize, goes_on: impl Fn() -> bool) -> Vec<i32> {
        self.try_all((first..first + count).map(|seed| seed as i32), goes_on)
    }

    /// Which parts of a file with prepared answers are needed for the same
    /// search: places and lengths. All seeds must be of one block.
    pub fn parts(&self, first: usize, count: usize) -> Vec<(usize, usize)> {
        self.sieve.parts(first % BLOCK, count)
    }
    /// The same finds as `search` has, but faster; `data` are the parts put
    /// together.
    pub fn search_prepared(
        &self,
        first: usize,
        count: usize,
        data: &[u8],
        goes_on: impl Fn() -> bool,
    ) -> Vec<i32> {
        let block = first / BLOCK * BLOCK;
        let good = self.sieve.sift(first - block, count, data);
        self.try_all(good.into_iter().map(|seed| (block + seed) as i32), goes_on)
    }

    fn try_all(&self, seeds: impl Iterator<Item = i32>, goes_on: impl Fn() -> bool) -> Vec<i32> {
        seeds
            .take_while(|_| goes_on())
            .filter(|&seed| self.query.found(seed, &self.game))
            .collect()
    }

    /// For each card the stars of this galaxy that are what it asks for.
    pub fn matches(&self, seed: i32) -> Vec<CardMatch> {
        self.query.matches(seed, &self.game)
    }
}
