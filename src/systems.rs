//! Finds galaxies that contain given systems ("cards" of the web page).
//!
//! The rules in `rules/` ask about one star at a time. A card asks more: which
//! planet has which resources, which moon belongs to which giant, and that two
//! cards are two different systems. Everything that is cheap to know is checked
//! first and rejects most galaxies; real veins are generated only for systems
//! that still can be the right ones.
use crate::data::enums::{SpectrType, StarType, VeinType};
use crate::data::galaxy::Galaxy;
use crate::data::game_desc::GameDesc;
use crate::data::planet::{Planet, VeinLimit};
use crate::data::star::Star;
use crate::data::star_planets::StarWithPlanets;
use crate::worldgen::galaxy_gen::{create_stars, place_stars};
use serde::{Deserialize, Serialize};
use std::cell::Cell;
use std::slice::from_ref;

/// Crude oil per second from the amount in a seep.
pub const OIL_RATE: f64 = 4e-5;
const METERS_PER_AU: f64 = 40000.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StarKind {
    #[serde(rename = "O")]
    O,
    #[serde(rename = "B")]
    B,
    #[serde(rename = "A")]
    A,
    #[serde(rename = "F")]
    F,
    #[serde(rename = "G")]
    G,
    #[serde(rename = "K")]
    K,
    #[serde(rename = "M")]
    M,
    BlueGiant,
    WhiteGiant,
    YellowGiant,
    RedGiant,
    WhiteDwarf,
    NeutronStar,
    BlackHole,
}

impl StarKind {
    pub fn of(star: &Star) -> Self {
        match star.star_type {
            StarType::WhiteDwarf => Self::WhiteDwarf,
            StarType::NeutronStar => Self::NeutronStar,
            StarType::BlackHole => Self::BlackHole,
            StarType::MainSeqStar => match star.get_spectr() {
                SpectrType::M => Self::M,
                SpectrType::K => Self::K,
                SpectrType::G => Self::G,
                SpectrType::F => Self::F,
                SpectrType::A => Self::A,
                SpectrType::B => Self::B,
                SpectrType::O | SpectrType::X => Self::O,
            },
            StarType::GiantStar => match star.get_spectr() {
                SpectrType::M | SpectrType::K => Self::RedGiant,
                SpectrType::G | SpectrType::F => Self::YellowGiant,
                SpectrType::A => Self::WhiteGiant,
                SpectrType::B | SpectrType::O | SpectrType::X => Self::BlueGiant,
            },
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", content = "value")]
pub enum Resource {
    Vein(VeinType),
    /// Item id of the gas.
    Gas(i32),
    /// Item id of the liquid.
    Ocean(i32),
}

/// At least this much of a resource; 0 = any amount will do. Oil and gases are
/// per second.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Need {
    pub resource: Resource,
    #[serde(default)]
    pub least: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PlanetSpec {
    /// Any of these; empty = any.
    pub themes: Vec<i32>,
    pub resources: Vec<Need>,
    pub tidal: bool,
    /// Position in `planets` of the giant that it orbits; it must come before
    /// this one. None = any orbit.
    pub around: Option<usize>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SystemSpec {
    /// Any of these; empty = any.
    pub stars: Vec<StarKind>,
    /// Distance from the starting system in light years.
    pub min_distance: f64,
    pub max_distance: Option<f64>,
    /// In the whole system.
    pub resources: Vec<Need>,
    pub planet_count: usize,
    /// `planet_count` is not only the least number.
    pub exact_count: bool,
    /// Different planets, each with what it must be.
    pub planets: Vec<PlanetSpec>,
    pub luminosity: f64,
    /// Radius of the largest Dyson sphere in AU.
    pub dyson_radius: f64,
    /// Planets inside of it.
    pub in_dyson: usize,
    pub tidal: usize,
    /// At most this many Dark Fog hives at the start of a game.
    pub max_hives: Option<i32>,
}

/// How far the systems of two cards are from each other: this is true about
/// each system of one of them and each system of the other one.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Link {
    /// Position of the other card. It can be the same one: then it is about all
    /// pairs of its systems.
    pub to: usize,
    /// Light years.
    pub min_distance: f64,
    pub max_distance: Option<f64>,
}
impl Link {
    fn allows(&self, distance: f64) -> bool {
        distance >= self.min_distance && self.max_distance.map_or(true, |most| distance <= most)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemCard {
    /// It is the starting system; other cards never are.
    #[serde(default)]
    pub start: bool,
    /// How many different systems like this there must be.
    #[serde(default = "one")]
    pub count: usize,
    /// Any of these will do.
    pub variants: Vec<SystemSpec>,
    #[serde(default)]
    pub links: Vec<Link>,
}
fn one() -> usize {
    1
}

/// Which systems of a galaxy are what a card asks for.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct CardMatch {
    /// Indexes of all stars that would do. If the card has links, the systems of
    /// the cards that it is linked with are there too, as far as they have to be.
    pub all: Vec<usize>,
    /// Those taken for this card so that every card has its own; empty if there
    /// are not enough for all cards.
    pub taken: Vec<usize>,
}

// ---------- one system ----------

type Veins = i64;

fn vein_total(planet: &Planet, vein: VeinType) -> Veins {
    if !planet.can_have_vein(&vein) {
        return 0;
    }
    planet
        .get_actual_veins()
        .iter()
        .filter(|v| v.vein_type == vein)
        .map(|v| v.amount as Veins)
        .sum()
}
/// `vein_total` of these planets is never more.
fn vein_limit(planets: &[Planet], vein: VeinType) -> f64 {
    let mut limit = VeinLimit::default();
    for planet in planets.iter().filter(|p| p.can_have_vein(&vein)) {
        limit += planet.get_vein_limit(&vein);
    }
    limit.amount()
}

impl Need {
    fn enough(&self, amount: f64) -> bool {
        amount > 0.0 && amount >= self.least
    }
    fn vein_enough(&self, vein: VeinType, amount: f64) -> bool {
        self.enough(if vein == VeinType::Oil {
            amount * OIL_RATE
        } else {
            amount
        })
    }

    /// By the type of the planet only.
    fn may_be_on(&self, planet: &Planet) -> bool {
        match self.resource {
            Resource::Vein(v) => planet.can_have_vein(&v),
            Resource::Gas(id) => {
                planet.is_gas_giant() && planet.get_theme().gas_items.contains(&id)
            }
            Resource::Ocean(id) => planet.get_theme().water_item_id == id,
        }
    }
    /// On these planets together. With `bound` real veins are not generated: then
    /// only "no" is certain, except for gases and oceans.
    fn on(&self, planets: &[Planet], bound: bool) -> bool {
        match self.resource {
            Resource::Vein(v) if bound => self.vein_enough(v, vein_limit(planets, v)),
            Resource::Vein(v) => {
                let mut total: Veins = 0;
                for (i, planet) in planets.iter().enumerate() {
                    if !planet.can_have_vein(&v) {
                        continue;
                    }
                    // Can the rest still make up for what is missing?
                    if !self.vein_enough(v, total as f64 + vein_limit(&planets[i..], v)) {
                        return false;
                    }
                    total += vein_total(planet, v);
                    if self.vein_enough(v, total as f64) {
                        return true;
                    }
                }
                false
            }
            Resource::Gas(id) => self.enough(
                planets
                    .iter()
                    .filter(|p| p.is_gas_giant())
                    .flat_map(|p| p.get_gases())
                    .filter(|(item, _)| *item == id)
                    .map(|(_, rate)| *rate as f64)
                    .sum(),
            ),
            Resource::Ocean(id) => planets.iter().any(|p| p.get_theme().water_item_id == id),
        }
    }
    fn is_vein(&self) -> bool {
        matches!(self.resource, Resource::Vein(_))
    }
}

/// How much is known about a system; what comes later costs more.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Level {
    /// The star itself.
    Star,
    /// Planets, moons and rotation.
    Planets,
    Position,
    Themes,
    /// Amounts, but only the most that real veins can have.
    Bounds,
    Exact,
}

impl PlanetSpec {
    fn meets(&self, planet: &Planet, level: Level) -> bool {
        match level {
            Level::Planets => {
                (!self.tidal || planet.is_tidal_locked())
                    && (self.themes.is_empty()
                        || self
                            .themes
                            .iter()
                            .any(|t| is_giant_theme(*t) == planet.is_gas_giant()))
            }
            Level::Themes => {
                self.meets(planet, Level::Planets)
                    && (self.themes.is_empty() || self.themes.contains(&planet.get_theme().id))
                    && self.resources.iter().all(|n| n.may_be_on(planet))
            }
            Level::Bounds => {
                self.meets(planet, Level::Themes)
                    && self.resources.iter().all(|n| n.on(from_ref(planet), true))
            }
            Level::Exact => {
                self.meets(planet, Level::Bounds)
                    && self
                        .resources
                        .iter()
                        .filter(|n| n.is_vein())
                        .all(|n| n.on(from_ref(planet), false))
            }
            Level::Star | Level::Position => true,
        }
    }
}

fn is_giant_theme(id: i32) -> bool {
    matches!(id, 2..=5 | 21)
}

/// Gives each wanted planet a different real one.
fn assign_planets(specs: &[PlanetSpec], planets: &[Planet], level: Level) -> bool {
    fn next(
        specs: &[PlanetSpec],
        planets: &[Planet],
        level: Level,
        taken: &mut Vec<usize>,
        known: &mut [[Option<bool>; MOST_PLANETS]],
    ) -> bool {
        let i = taken.len();
        let Some(spec) = specs.get(i) else {
            return true;
        };
        for (j, planet) in planets.iter().enumerate() {
            if taken.contains(&j) {
                continue;
            }
            if let Some(giant) = spec.around {
                if planet.get_orbit_around() != Some(taken[giant]) {
                    continue;
                }
            }
            if !*known[i][j].get_or_insert_with(|| spec.meets(planet, level)) {
                continue;
            }
            taken.push(j);
            if next(specs, planets, level, taken, known) {
                return true;
            }
            taken.pop();
        }
        false
    }
    if specs.is_empty() {
        return true;
    }
    if specs.len() > planets.len() {
        return false;
    }
    next(
        specs,
        planets,
        level,
        &mut Vec::with_capacity(specs.len()),
        &mut [[None; MOST_PLANETS]; MOST_PLANETS],
    )
}
const MOST_PLANETS: usize = 6;

impl SystemSpec {
    fn needs(&self) -> impl Iterator<Item = &Need> {
        self.resources
            .iter()
            .chain(self.planets.iter().flat_map(|p| p.resources.iter()))
    }
    /// Is there anything to check at this level?
    fn has(&self, level: Level) -> bool {
        match level {
            Level::Star => true,
            Level::Planets => {
                self.planet_count > 0
                    || self.in_dyson > 0
                    || self.tidal > 0
                    || !self.planets.is_empty()
            }
            Level::Position => {
                self.min_distance > 0.0 || self.max_distance.is_some() || self.max_hives.is_some()
            }
            Level::Themes => {
                self.needs().next().is_some() || self.planets.iter().any(|p| !p.themes.is_empty())
            }
            Level::Bounds => self
                .needs()
                .any(|n| !matches!(n.resource, Resource::Ocean(_))),
            Level::Exact => self.needs().any(|n| n.is_vein()),
        }
    }

    /// Everything of the levels before is already known to be right.
    fn meets(&self, sp: &StarWithPlanets, level: Level) -> bool {
        let star = &sp.star;
        match level {
            Level::Star => {
                (self.stars.is_empty() || self.stars.contains(&StarKind::of(star)))
                    && (self.luminosity <= 0.0
                        // Both rounded to what the game shows.
                        || star.get_luminosity() >= self.luminosity as f32)
                    && (self.dyson_radius <= 0.0
                        || star.get_dyson_radius() as f64
                            >= (self.dyson_radius * METERS_PER_AU).round())
            }
            Level::Planets => {
                let planets = sp.get_planets();
                let n = planets.len();
                n >= self.planet_count
                    && (!self.exact_count || self.planet_count == 0 || n == self.planet_count)
                    && (self.tidal == 0
                        || planets.iter().filter(|p| p.is_tidal_locked()).count() >= self.tidal)
                    && (self.in_dyson == 0 || {
                        let radius = star.get_dyson_radius() as f32;
                        planets
                            .iter()
                            .filter(|p| p.get_sun_distance() * (METERS_PER_AU as f32) < radius)
                            .count()
                            >= self.in_dyson
                    })
                    && assign_planets(&self.planets, planets, level)
            }
            Level::Position => {
                let distance = star.get_position().magnitude();
                distance >= self.min_distance
                    && self.max_distance.map_or(true, |most| distance <= most)
                    && self
                        .max_hives
                        .map_or(true, |most| star.get_initial_hive_count() <= most)
            }
            Level::Themes => {
                let planets = sp.get_planets();
                self.resources
                    .iter()
                    .all(|n| planets.iter().any(|p| n.may_be_on(p)))
                    && assign_planets(&self.planets, planets, level)
            }
            Level::Bounds | Level::Exact => {
                let planets = sp.get_planets();
                let bound = level == Level::Bounds;
                self.resources
                    .iter()
                    .filter(|n| bound || n.is_vein())
                    .all(|n| n.on(planets, bound))
                    && (!self.planets.iter().any(|p| !p.resources.is_empty())
                        || assign_planets(&self.planets, planets, level))
            }
        }
    }
}

// ---------- the galaxy ----------

/// Gives every card as many different stars as it asks for. `None` = there are
/// not enough of them.
fn assign_stars(cards: &[(u64, usize)]) -> Option<Vec<Vec<usize>>> {
    const FREE: usize = usize::MAX;
    fn place(card: usize, cards: &[(u64, usize)], owner: &mut [usize; 64], seen: &mut u64) -> bool {
        loop {
            let options = cards[card].0 & !*seen;
            if options == 0 {
                return false;
            }
            let star = options.trailing_zeros() as usize;
            *seen |= 1 << star;
            if owner[star] == FREE || place(owner[star], cards, owner, seen) {
                owner[star] = card;
                return true;
            }
        }
    }
    if cards
        .iter()
        .any(|(mask, n)| (mask.count_ones() as usize) < *n)
    {
        return None;
    }
    let mut owner = [FREE; 64];
    for (card, (_, count)) in cards.iter().enumerate() {
        for _ in 0..*count {
            if !place(card, cards, &mut owner, &mut 0) {
                return None;
            }
        }
    }
    let mut taken = vec![vec![]; cards.len()];
    for (star, card) in owner.into_iter().enumerate() {
        if card != FREE {
            taken[card].push(star);
        }
    }
    Some(taken)
}

fn bits(mask: u64) -> impl Iterator<Item = usize> {
    (0..64).filter(move |i| mask & (1 << i) != 0)
}

/// Links between cards once it is known how far the stars are from each other.
struct Links<'q> {
    links: &'q [(usize, Link)],
    /// For each link and each star the stars that are as far from it as the link
    /// wants.
    reach: Vec<[u64; 64]>,
}

impl Links<'_> {
    /// What is left for the cards when one of them takes a star.
    fn take(&self, wanted: &[(u64, usize)], card: usize, star: usize) -> Vec<(u64, usize)> {
        let mut rest = wanted.to_vec();
        for (mask, _) in &mut rest {
            *mask &= !(1 << star);
        }
        rest[card].1 -= 1;
        for ((from, link), reach) in self.links.iter().zip(&self.reach) {
            if *from == card {
                rest[link.to].0 &= reach[star];
            }
            if link.to == card {
                rest[*from].0 &= reach[star];
            }
        }
        rest
    }

    /// The same as `assign_stars`, but all links hold too.
    fn assign(&self, wanted: &[(u64, usize)]) -> Option<Vec<Vec<usize>>> {
        let taken = assign_stars(wanted)?;
        // The linked card with the least choice comes first.
        let next = self
            .links
            .iter()
            .flat_map(|(from, link)| [*from, link.to])
            .filter(|card| wanted[*card].1 > 0)
            .min_by_key(|card| wanted[*card].0.count_ones() as usize - wanted[*card].1);
        let Some(card) = next else {
            return Some(taken);
        };
        bits(wanted[card].0).find_map(|star| {
            let mut rest = self.take(wanted, card, star);
            // One card takes its stars in order: no group is tried twice.
            rest[card].0 &= !0 << star;
            let mut taken = self.assign(&rest)?;
            taken[card].insert(0, star);
            Some(taken)
        })
    }

    /// Cards that are linked with this one, also through others.
    fn around(&self, card: usize) -> u128 {
        let mut all = 1 << card;
        loop {
            let before = all;
            for (from, link) in self.links {
                let both = 1 << from | 1 << link.to;
                if all & both != 0 {
                    all |= both;
                }
            }
            if all == before {
                return all;
            }
        }
    }
    /// Stars with which the cards linked with this one can have theirs.
    fn good_for(&self, card: usize, wanted: &[(u64, usize)]) -> u64 {
        let is_linked = |(from, link): &(usize, Link)| *from == card || link.to == card;
        if !self.links.iter().any(is_linked) {
            return wanted[card].0;
        }
        let around = self.around(card);
        let mut wanted = wanted.to_vec();
        for (other, (_, count)) in wanted.iter_mut().enumerate() {
            if around & 1 << other == 0 {
                *count = 0;
            }
        }
        bits(wanted[card].0)
            .filter(|star| self.assign(&self.take(&wanted, card, *star)).is_some())
            .fold(0, |all, star| all | 1 << star)
    }
}
/// More cards than this cannot be linked: `Links::around` has a bit for each.
const MOST_LINKED: usize = 128;

#[derive(Debug, Clone)]
pub struct Query {
    cards: Vec<SystemCard>,
    /// Links of all cards, each with the position of its card.
    links: Vec<(usize, Link)>,
    /// Cheap checks in the order in which they pay off.
    levels: Vec<Level>,
}

/// One galaxy while it is being searched.
struct Search<'q, 'g> {
    query: &'q Query,
    galaxy: Galaxy<'g>,
    /// For every variant of every card the stars that still can be it.
    masks: Vec<Vec<u64>>,
    placed: bool,
    /// None = it is not known yet how far the stars are from each other.
    links: Option<Links<'q>>,
    /// So many stars have the climate of their planets decided.
    decided: usize,
}

impl Query {
    pub fn new(mut cards: Vec<SystemCard>) -> Self {
        for card in &mut cards {
            if card.start {
                card.count = 1;
            }
        }
        let count = cards.len().min(MOST_LINKED);
        let links: Vec<(usize, Link)> = cards[..count]
            .iter()
            .enumerate()
            .flat_map(|(i, card)| card.links.iter().map(move |link| (i, link.clone())))
            .filter(|(_, link)| link.to < count)
            .collect();
        let near = !links.is_empty()
            || cards
                .iter()
                .flat_map(|c| &c.variants)
                .any(|v| v.min_distance > 0.0 || v.max_distance.is_some());
        let levels = if near {
            // Fewer stars are left for the more costly planets.
            [
                Level::Star,
                Level::Planets,
                Level::Position,
                Level::Themes,
                Level::Bounds,
            ]
        } else {
            [
                Level::Star,
                Level::Planets,
                Level::Themes,
                Level::Position,
                Level::Bounds,
            ]
        }
        .into_iter()
        .filter(|l| {
            cards.iter().flat_map(|c| &c.variants).any(|v| v.has(*l))
                || (*l == Level::Position && !links.is_empty())
        })
        .collect();
        Self {
            cards,
            links,
            levels,
        }
    }

    /// Does the galaxy have all the systems?
    pub fn found(&self, seed: i32, game_desc: &GameDesc) -> bool {
        let habitable_count = Cell::new(0_i32);
        let mut search = Search::new(self, seed, game_desc, &habitable_count);
        for level in &self.levels {
            search.narrow(*level);
            if search.assign().is_none() {
                return false;
            }
        }
        search.confirm()
    }

    /// All systems that are what the cards ask for, whether or not the galaxy
    /// has everything.
    pub fn matches(&self, seed: i32, game_desc: &GameDesc) -> Vec<CardMatch> {
        let habitable_count = Cell::new(0_i32);
        let mut search = Search::new(self, seed, game_desc, &habitable_count);
        for level in &self.levels {
            search.narrow(*level);
        }
        search.narrow(Level::Exact);
        let wanted = search.wanted();
        let taken = search
            .assign()
            .unwrap_or_else(|| vec![vec![]; wanted.len()]);
        taken
            .into_iter()
            .enumerate()
            .map(|(card, taken)| {
                let good = match &search.links {
                    Some(links) => links.good_for(card, &wanted),
                    None => wanted[card].0,
                };
                CardMatch {
                    all: bits(good).collect(),
                    taken,
                }
            })
            .collect()
    }
}

impl<'q, 'g> Search<'q, 'g> {
    fn new(
        query: &'q Query,
        seed: i32,
        game_desc: &'g GameDesc,
        habitable_count: &'g Cell<i32>,
    ) -> Self {
        let everywhere = u64::MAX >> (64 - game_desc.star_count);
        Self {
            query,
            galaxy: Galaxy {
                seed,
                stars: create_stars(seed, game_desc, habitable_count),
            },
            masks: query
                .cards
                .iter()
                .map(|c| vec![if c.start { 1 } else { everywhere & !1 }; c.variants.len()])
                .collect(),
            placed: false,
            links: None,
            decided: 0,
        }
    }

    /// Stars for each card and how many it needs.
    fn wanted(&self) -> Vec<(u64, usize)> {
        self.masks
            .iter()
            .zip(&self.query.cards)
            .map(|(variants, card)| (variants.iter().fold(0, |a, b| a | b), card.count))
            .collect()
    }
    /// Gives every card its own stars; `None` = that is not possible.
    fn assign(&self) -> Option<Vec<Vec<usize>>> {
        let wanted = self.wanted();
        match &self.links {
            Some(links) => links.assign(&wanted),
            None => assign_stars(&wanted),
        }
    }

    fn place(&mut self) {
        if !self.placed {
            place_stars(self.galaxy.seed, &self.galaxy.stars);
            self.placed = true;
        }
    }
    /// Generates what the level needs to know about a star.
    fn prepare(&mut self, star: usize, level: Level) {
        match level {
            Level::Position | Level::Bounds => self.place(),
            Level::Themes => {
                // How many planets have life so far decides about the next one,
                // so the stars must come one after another.
                while self.decided <= star {
                    for planet in self.galaxy.stars[self.decided].get_planets() {
                        planet.get_climate();
                    }
                    self.decided += 1;
                }
                // Planets of one star never share a type: the order matters.
                self.galaxy.stars[star].load_planets();
            }
            _ => {}
        }
    }

    fn narrow(&mut self, level: Level) {
        let query = self.query;
        for (c, card) in query.cards.iter().enumerate() {
            for (v, spec) in card.variants.iter().enumerate() {
                if !spec.has(level) {
                    continue;
                }
                for star in bits(self.masks[c][v]) {
                    self.prepare(star, level);
                    if !spec.meets(&self.galaxy.stars[star], level) {
                        self.masks[c][v] &= !(1 << star);
                    }
                }
            }
        }
        if level == Level::Position && !query.links.is_empty() {
            self.place();
            self.links = Some(self.measure());
        }
        if self.links.is_some() {
            self.narrow_links();
        }
    }

    /// How far the stars that are left are from each other.
    fn measure(&self) -> Links<'q> {
        let wanted = self.wanted();
        let position = |star: usize| self.galaxy.stars[star].star.get_position();
        let links = &self.query.links[..];
        let reach = links.iter().map(|(from, link)| {
            let mut reach = [0; 64];
            for a in bits(wanted[*from].0) {
                for b in bits(wanted[link.to].0) {
                    if a != b && link.allows(position(a).distance_from(&position(b))) {
                        reach[a] |= 1 << b;
                        reach[b] |= 1 << a;
                    }
                }
            }
            reach
        });
        Links {
            links,
            reach: reach.collect(),
        }
    }
    /// Leaves out the stars that do not have enough systems of a linked card as
    /// far as they have to be.
    fn narrow_links(&mut self) {
        let Some(links) = &self.links else {
            return;
        };
        let mut wanted = self.wanted();
        loop {
            let before = wanted.clone();
            for ((from, link), reach) in links.links.iter().zip(&links.reach) {
                for (card, other) in [(*from, link.to), (link.to, *from)] {
                    let (options, count) = wanted[other];
                    let count = count.saturating_sub((card == other) as usize);
                    for star in bits(wanted[card].0) {
                        if ((options & reach[star]).count_ones() as usize) < count {
                            wanted[card].0 &= !(1 << star);
                        }
                    }
                }
            }
            if wanted == before {
                break;
            }
        }
        for (variants, (good, _)) in self.masks.iter_mut().zip(wanted) {
            for mask in variants {
                *mask &= good;
            }
        }
    }

    /// Generates real veins, but no more than it takes to be sure.
    fn confirm(&mut self) -> bool {
        let query = self.query;
        let mut sure = vec![0_u64; query.cards.len()];
        loop {
            let Some(taken) = self.assign() else {
                return false;
            };
            let mut failed = false;
            'cards: for (c, stars) in taken.into_iter().enumerate() {
                for star in stars {
                    if sure[c] & (1 << star) != 0 {
                        continue;
                    }
                    let mut good = false;
                    for (v, spec) in query.cards[c].variants.iter().enumerate() {
                        let mask = &mut self.masks[c][v];
                        if *mask & (1 << star) == 0 {
                            continue;
                        }
                        if !spec.has(Level::Exact)
                            || spec.meets(&self.galaxy.stars[star], Level::Exact)
                        {
                            good = true;
                            break;
                        }
                        *mask &= !(1 << star);
                    }
                    if good {
                        sure[c] |= 1 << star;
                    } else {
                        failed = true;
                        break 'cards;
                    }
                }
            }
            if !failed {
                return true;
            }
        }
    }
}
