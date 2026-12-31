//! What is cheap to know about every galaxy, prepared in advance. A search for
//! a rare seed then has to look only at a few of them.
//!
//! For each seed there are answers to some two hundred simple questions, such as
//! "how far is the nearest O star?" or "how much iron can the starting system
//! have?". From the cards follows which answers must be good; other seeds are
//! skipped. The rest goes through the usual search, so the finds are the same
//! with these answers and without them.
//!
//! One file is for a block of a million seeds. All answers to one question are
//! next to each other in it, so that only those that matter have to be read.
use crate::data::enums::{PlanetType, ThemeDistribute, VeinType};
use crate::data::game_desc::GameDesc;
use crate::data::theme_proto::THEME_PROTOS;
use crate::systems::{Need, Resource, StarKind, SystemCard, SystemSpec, OIL_RATE};
use crate::worldgen::galaxy_gen::{create_stars, place_stars};
use std::cell::Cell;
use std::sync::LazyLock;

/// Seeds in one file.
pub const BLOCK: usize = 1_000_000;
/// It must grow whenever the same question gets other answers than before.
const VERSION: usize = 1;

/// The answers are only for these games. Hives do not matter.
pub fn is_for(game: &GameDesc) -> bool {
    game.star_count == GAME.star_count && game.resource_multiplier == GAME.resource_multiplier
}
const GAME: GameDesc = GameDesc {
    star_count: 64,
    resource_multiplier: 1.0,
    hive_initial_colonize: 1.0,
    hive_max_density: 1.0,
    use_actual_veins: true,
};

// ---------- questions ----------

/// Distances in light years. The answer is the first of them that is not less
/// than the distance of the nearest system, or `NOWHERE`.
const STEPS: [f64; 15] = [
    3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 14.0, 16.0, 20.0, 25.0, 1e9,
];
const NOWHERE: u8 = STEPS.len() as u8;

/// Resources are all veins in the order of their types, then gases and oceans.
const VEINS: usize = 14;
const RESOURCES: usize = VEINS + 5;
const OIL: usize = VeinType::Oil as usize - 1;
const WATER: usize = VEINS + 3;
const SULFURIC_ACID: usize = VEINS + 4;
fn resource_index(resource: Resource) -> Option<usize> {
    Some(match resource {
        Resource::Vein(VeinType::None | VeinType::Max) => return None,
        Resource::Vein(v) => v as usize - 1,
        Resource::Gas(1011) => VEINS,
        Resource::Gas(1120) => VEINS + 1,
        Resource::Gas(1121) => VEINS + 2,
        Resource::Ocean(1000) => WATER,
        Resource::Ocean(1116) => SULFURIC_ACID,
        _ => return None,
    })
}

/// Something that may be true about one system.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Fact {
    Star(StarKind),
    /// It has this resource.
    Has(usize),
    /// It may have at least this much of it; oil and gases are per second.
    Amount(usize, f64),
    /// One of its planets has one of these themes: a bit for each id.
    Theme(u32),
    /// At least so many planets.
    Planets(usize),
    /// ... that always face the star with the same side.
    Locked(usize),
    /// ... that orbit the same giant.
    Moons(usize),
}
use Fact::*;

impl Fact {
    /// Whenever this is true, the other one is true as well.
    fn says(&self, other: &Self) -> bool {
        match (self, other) {
            (Star(a), Star(b)) => a == b,
            (Has(a), Has(b)) | (Amount(a, _), Has(b)) => a == b,
            (Amount(a, x), Amount(b, y)) => a == b && x >= y,
            (Theme(a), Theme(b)) => a & !b == 0,
            (Planets(a), Planets(b)) | (Locked(a), Locked(b)) | (Moons(a), Moons(b)) => a >= b,
            _ => false,
        }
    }
}
fn all_said(facts: &[Fact], by: &[Fact]) -> bool {
    facts.iter().all(|f| by.iter().any(|b| b.says(f)))
}

#[derive(Debug, Clone, PartialEq)]
enum Field {
    /// "How far is the nearest system about which all of this is true?" The
    /// number is 2 for the second nearest one. The starting system does not
    /// count. 4 bits.
    Near(Vec<Fact>, usize),
    /// Is it true about the starting system? 1 bit.
    Start(Fact),
    /// How much of a resource can the starting system have? 8 bits.
    StartAmount(usize),
}
impl Field {
    fn bits(&self) -> usize {
        match self {
            Self::Near(..) => 4,
            Self::Start(_) => 1,
            Self::StartAmount(_) => 8,
        }
    }
}

const fn themes<const N: usize>(ids: [i32; N]) -> u32 {
    let mut all = 0;
    let mut i = 0;
    while i < N {
        all |= 1 << ids[i];
        i += 1;
    }
    all
}
/// As players know them.
const GAS_GIANTS: u32 = themes([2, 3, 21]);
const ICE_GIANTS: u32 = themes([4, 5]);

/// Everything that a file has, in this order. The questions were chosen by how
/// much time they save when somebody looks for rare seeds; even with several
/// times more of them it would hardly be less.
static FIELDS: LazyLock<Vec<Field>> = LazyLock::new(|| {
    use StarKind::*;
    let mut fields: Vec<Field> = vec![];
    let mut ask = |facts: &[Fact]| fields.push(Field::Near(facts.to_vec(), 1));
    let kinds = [
        O,
        B,
        A,
        F,
        G,
        K,
        M,
        BlueGiant,
        WhiteGiant,
        YellowGiant,
        RedGiant,
        WhiteDwarf,
        NeutronStar,
        BlackHole,
    ];
    for kind in kinds {
        ask(&[Star(kind)]);
    }
    // The first one is only where the game starts.
    for id in 2..=25 {
        ask(&[Theme(themes([id]))]);
    }
    ask(&[Theme(GAS_GIANTS)]);
    ask(&[Theme(ICE_GIANTS)]);
    for n in [5, 6] {
        ask(&[Planets(n)]);
    }
    for n in [1, 2, 3] {
        ask(&[Locked(n)]);
    }
    for resource in 0..RESOURCES {
        ask(&[Has(resource)]);
        ask(&[Star(O), Has(resource)]);
    }
    // All pairs of what is rare.
    let rare = [7, 8, 9, 10, 11, 12, WATER, SULFURIC_ACID];
    for (i, a) in rare.iter().enumerate() {
        for b in &rare[i + 1..] {
            ask(&[Has(*a), Has(*b)]);
        }
    }
    ask(&[Star(O), Planets(6)]);
    ask(&[Star(O), Locked(1)]);
    ask(&[Star(O), Locked(2)]);
    // Millions; the last ones are close to the most that there is anywhere.
    let millions: [[f64; 4]; VEINS] = [
        [60.0, 95.0, 200.0, 400.0],
        [60.0, 95.0, 200.0, 450.0],
        [33.0, 50.0, 100.0, 200.0],
        [57.0, 80.0, 180.0, 350.0],
        [55.0, 85.0, 180.0, 350.0],
        [22.0, 40.0, 70.0, 120.0],
        [2.4, 3.5, 4.4, 5.3],
        [10.0, 25.0, 50.0, 120.0],
        [5.0, 11.0, 25.0, 60.0],
        [2.2, 8.8, 20.0, 50.0],
        [3.8, 10.0, 20.0, 40.0],
        [4.7, 17.0, 48.0, 110.0],
        [4.0, 12.0, 25.0, 50.0],
        [2.7, 6.0, 10.5, 20.0],
    ];
    for (vein, amounts) in millions.iter().enumerate() {
        for amount in amounts {
            let one = if vein == OIL { OIL_RATE } else { 1.0 };
            ask(&[Amount(vein, amount * 1e6 * one)]);
        }
    }
    let per_second = [
        [0.4, 0.7, 1.0, 1.4],
        [0.6, 1.2, 2.0, 3.0],
        [0.03, 0.06, 0.1, 0.16],
    ];
    for (gas, rates) in per_second.iter().enumerate() {
        for rate in rates {
            ask(&[Amount(VEINS + gas, *rate)]);
        }
    }
    for kind in [O, B, A, WhiteDwarf, NeutronStar] {
        fields.push(Field::Near(vec![Star(kind)], 2));
    }

    // It is always a G star with four planets, and in 400 000 galaxies nothing
    // else than this was there.
    for id in [2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 17, 19, 20, 23, 24] {
        fields.push(Field::Start(Theme(themes([id]))));
    }
    fields.push(Field::Start(Locked(1)));
    fields.push(Field::Start(Locked(2)));
    fields.push(Field::Start(Moons(2)));
    fields.push(Field::Start(Moons(3)));
    for resource in [0, 1, 2, 3, 4, 5, 6, 7, 12, VEINS, VEINS + 1, VEINS + 2] {
        fields.push(Field::StartAmount(resource));
    }
    fields
});

/// Amounts in steps of 6 %; 0 is nothing.
fn amount_code(resource: usize, amount: f64, up: bool) -> u8 {
    if amount <= 0.0 {
        return 0;
    }
    let least = match resource {
        OIL => 0.8,
        r if r < VEINS => 20_000.0,
        _ => 0.01,
    };
    let steps = (amount / least).log2() * 12.0;
    (if up { steps.ceil() } else { steps.floor() }).clamp(1.0, 255.0) as u8
}

// ---------- files ----------

/// So long is what a file begins and ends with.
pub const MARK: usize = 128;

/// What the file of a block begins and ends with. A file that was not finished,
/// or that has other answers, does not.
pub fn mark(block: usize) -> [u8; MARK] {
    static DIGEST: LazyLock<u64> = LazyLock::new(|| {
        let text = format!("{STEPS:?}{:?}", *FIELDS);
        text.bytes().fold(0xcbf29ce484222325, |hash, byte| {
            (hash ^ byte as u64).wrapping_mul(0x100000001b3)
        })
    });
    let first = block * BLOCK;
    let text = format!(
        "DSP Seed Finder: prepared answers about seeds {first} to {}, version {VERSION}-{:x}",
        first + BLOCK - 1,
        *DIGEST
    );
    let mut mark = [b' '; MARK];
    mark[..text.len()].copy_from_slice(text.as_bytes());
    mark[MARK - 1] = b'\n';
    mark
}
pub fn file_name(block: usize) -> String {
    format!("dsp-seeds-{block:02}.dat")
}
/// Bytes in a file.
pub fn file_size() -> usize {
    MARK + size_for(BLOCK) + MARK
}

/// Size of all answers about so many seeds, which must be a multiple of 8.
fn size_for(seeds: usize) -> usize {
    FIELDS.iter().map(|f| f.bits()).sum::<usize>() * seeds / 8
}
/// Where the answers to each question begin when there are so many seeds.
fn places(seeds: usize) -> Vec<usize> {
    let mut at = 0;
    FIELDS
        .iter()
        .map(|field| {
            let begin = at;
            at += field.bits() * seeds / 8;
            begin
        })
        .collect()
}

/// A file while it is being put together.
pub struct Block(Vec<u8>);
impl Block {
    pub fn new(block: usize) -> Self {
        let mut bytes = vec![0; file_size()];
        bytes[..MARK].copy_from_slice(&mark(block));
        let end = bytes.len() - MARK;
        bytes[end..].copy_from_slice(&mark(block));
        Self(bytes)
    }
    /// Adds what `prepare` returned for some seeds of the block; `first` is the
    /// first of them.
    pub fn put(&mut self, first: usize, piece: &[u8]) {
        let first = first % BLOCK;
        let count = piece.len() / size_for(8) * 8;
        let from = places(count);
        for ((field, from), to) in FIELDS.iter().zip(from).zip(places(BLOCK)) {
            let size = field.bits() * count / 8;
            let to = MARK + to + field.bits() * first / 8;
            self.0[to..to + size].copy_from_slice(&piece[from..from + size]);
        }
    }
    pub fn bytes(&self) -> &[u8] {
        &self.0
    }
}

// ---------- answers ----------

/// What is cheap to know about the systems of a galaxy. The starting system is
/// the first, others are sorted by their distance.
struct Known {
    steps: [u8; 64],
    stars: [StarKind; 64],
    themes: [u32; 64],
    planets: [usize; 64],
    locked: [usize; 64],
    moons: [usize; 64],
    amounts: [[f64; 64]; RESOURCES],
}

impl Known {
    fn new(seed: i32) -> Self {
        let habitable_count = Cell::new(0);
        let stars = create_stars(seed, &GAME, &habitable_count);
        place_stars(seed, &stars);
        // The order of stars matters here, see `Search::prepare`.
        for sp in &stars {
            sp.load_planets();
        }
        let distances = stars.iter().map(|sp| sp.star.get_position().magnitude());
        let mut sorted: Vec<(f64, usize)> = distances.zip(0..).collect();
        sorted.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
        let mut known = Self {
            steps: [0; 64],
            stars: [StarKind::G; 64],
            themes: [0; 64],
            planets: [0; 64],
            locked: [0; 64],
            moons: [0; 64],
            amounts: [[0.0; 64]; RESOURCES],
        };
        for (i, (distance, star)) in sorted.into_iter().enumerate() {
            let sp = &stars[star];
            known.steps[i] = STEPS.iter().position(|step| distance <= *step).unwrap() as u8;
            known.stars[i] = StarKind::of(&sp.star);
            for (vein, most) in sp.get_max_veins()[1..].iter().enumerate() {
                let one = if vein == OIL { OIL_RATE } else { 1.0 };
                known.amounts[vein][i] = most * one;
            }
            let planets = sp.get_planets();
            known.planets[i] = planets.len();
            let mut moons = [0; 6];
            for planet in planets {
                let theme = planet.get_theme();
                known.themes[i] |= 1 << theme.id;
                known.locked[i] += planet.is_tidal_locked() as usize;
                if let Some(giant) = planet.get_orbit_around() {
                    moons[giant] += 1;
                }
                if let Some(ocean) = resource_index(Resource::Ocean(theme.water_item_id)) {
                    known.amounts[ocean][i] = 1.0;
                }
                for (gas, rate) in planet.get_gases() {
                    if let Some(gas) = resource_index(Resource::Gas(*gas)) {
                        // The last digits may differ between a browser and
                        // a program.
                        known.amounts[gas][i] += *rate as f64 * 1.000001;
                    }
                }
            }
            known.moons[i] = moons.into_iter().max().unwrap();
        }
        known
    }

    /// About which systems is it true? One bit for each.
    fn which(&self, fact: &Fact) -> u64 {
        fn bits(is: impl Fn(usize) -> bool) -> u64 {
            (0..64).fold(0, |all, i| all | (is(i) as u64) << i)
        }
        match *fact {
            Star(kind) => bits(|i| self.stars[i] == kind),
            Has(resource) => bits(|i| self.amounts[resource][i] > 0.0),
            Amount(resource, least) => bits(|i| self.amounts[resource][i] >= least),
            Theme(any) => bits(|i| self.themes[i] & any != 0),
            Planets(n) => bits(|i| self.planets[i] >= n),
            Locked(n) => bits(|i| self.locked[i] >= n),
            Moons(n) => bits(|i| self.moons[i] >= n),
        }
    }
}

/// Answers about `count` seeds from `first` on; both must be multiples of 8.
pub fn prepare(first: usize, count: usize) -> Vec<u8> {
    // Many questions are about the same facts.
    static FACTS: LazyLock<(Vec<Fact>, Vec<Vec<usize>>)> = LazyLock::new(|| {
        let mut facts: Vec<Fact> = vec![];
        let asked = FIELDS
            .iter()
            .map(|field| match field {
                Field::Near(all, _) => all.clone(),
                Field::Start(fact) => vec![*fact],
                Field::StartAmount(_) => vec![],
            })
            .map(|all| {
                all.iter()
                    .map(|fact| {
                        facts.iter().position(|f| f == fact).unwrap_or_else(|| {
                            facts.push(*fact);
                            facts.len() - 1
                        })
                    })
                    .collect()
            })
            .collect();
        (facts, asked)
    });
    let (facts, asked) = &*FACTS;
    let places = places(count);
    let mut answers = vec![0; size_for(count)];
    let mut known_facts = vec![0; facts.len()];
    for i in 0..count {
        let known = Known::new((first + i) as i32);
        for (bits, fact) in known_facts.iter_mut().zip(facts) {
            *bits = known.which(fact);
        }
        for ((field, asked), place) in FIELDS.iter().zip(asked).zip(&places) {
            let mut systems = asked.iter().fold(!0, |all, f| all & known_facts[*f]);
            match field {
                Field::Near(_, nth) => {
                    systems &= !1;
                    for _ in 1..*nth {
                        systems &= systems.wrapping_sub(1);
                    }
                    let answer = match systems {
                        0 => NOWHERE,
                        _ => known.steps[systems.trailing_zeros() as usize],
                    };
                    answers[place + i / 2] |= answer << (i % 2 * 4);
                }
                Field::Start(_) => answers[place + i / 8] |= ((systems & 1) as u8) << (i % 8),
                Field::StartAmount(r) => {
                    answers[place + i] = amount_code(*r, known.amounts[*r][0], true)
                }
            }
        }
    }
    answers
}

// ---------- which seeds are worth looking at ----------

/// Which seeds can have what the cards ask for.
#[derive(Debug, Clone)]
pub struct Sieve {
    /// Those that have to be read.
    fields: Vec<usize>,
    /// Every card needs one of its ways to be open: then all steps of the way
    /// have at least one good answer.
    cards: Vec<Vec<Way>>,
}
type Way = Vec<Step>;
type Step = Vec<Test>;
#[derive(Debug, Clone, Copy, PartialEq)]
struct Test {
    field: usize,
    /// Distances must not be greater, amounts must not be smaller.
    limit: u8,
}

/// What must be true about a system for this. Planets that can be of several
/// types are left out.
fn facts_of(spec: &SystemSpec) -> Vec<Fact> {
    let mut facts = vec![
        Planets(spec.planet_count.max(spec.planets.len())),
        Locked(
            spec.tidal
                .max(spec.planets.iter().filter(|p| p.tidal).count()),
        ),
    ];
    for giant in 0..spec.planets.len() {
        let moons = spec.planets.iter().filter(|p| p.around == Some(giant));
        facts.push(Moons(moons.count()));
    }
    for planet in &spec.planets {
        if let [id] = planet.themes[..] {
            facts.push(Theme(themes([id])));
        }
    }
    let on_planets = spec.planets.iter().flat_map(|p| &p.resources);
    for need in spec.resources.iter().chain(on_planets.clone()) {
        let Some(resource) = resource_index(need.resource) else {
            continue;
        };
        facts.push(Has(resource));
        // Each of the planets needs its own.
        let least = |n: &&Need| n.resource == need.resource && n.least > 0.0;
        let together: f64 = on_planets.clone().filter(least).map(|n| n.least).sum();
        let amount = together.max(need.least);
        if amount > 0.0 {
            facts.push(Amount(resource, amount));
        }
    }
    facts
}
/// Themes for each planet that can have several of them.
fn choices_of(spec: &SystemSpec) -> impl Iterator<Item = u32> + '_ {
    let several = spec.planets.iter().filter(|p| p.themes.len() > 1);
    several.map(|p| p.themes.iter().fold(0, |all, id| all | 1 << id))
}

/// The way for a starting system.
fn start_way(spec: &SystemSpec) -> Way {
    let facts = facts_of(spec);
    let mut way: Way = vec![];
    for (field, known) in FIELDS.iter().enumerate() {
        match known {
            Field::Start(fact) if all_said(&[*fact], &facts) => {
                way.push(vec![Test { field, limit: 1 }])
            }
            Field::StartAmount(resource) => {
                let least = facts.iter().filter_map(|f| match f {
                    Has(r) if r == resource => Some(1),
                    Amount(r, least) if r == resource => {
                        Some(amount_code(*resource, *least, false))
                    }
                    _ => None,
                });
                if let Some(limit) = least.max() {
                    way.push(vec![Test { field, limit }]);
                }
            }
            _ => {}
        }
    }
    for mut choice in choices_of(spec) {
        for theme in THEME_PROTOS.iter() {
            // The game never puts these there.
            if theme.distribute == ThemeDistribute::Interstellar
                && theme.planet_type != PlanetType::Desert
            {
                choice &= !(1 << theme.id);
            }
        }
        way.extend(step_for(choice, 1, |theme| Field::Start(theme)));
    }
    way
}

/// The way for a system with this kind of star; `None` = any kind. There must
/// be `count` of them.
fn near_way(spec: &SystemSpec, star: Option<StarKind>, count: usize) -> Way {
    let limit = limit_for(spec.max_distance);
    let mut facts = facts_of(spec);
    facts.extend(star.map(Star));
    let useful: Vec<(usize, &Vec<Fact>, usize)> = FIELDS
        .iter()
        .enumerate()
        .filter_map(|(field, known)| match known {
            Field::Near(about, nth) if *nth <= count && all_said(about, &facts) => {
                Some((field, about, *nth))
            }
            _ => None,
        })
        .collect();
    let mut way: Way = useful
        .iter()
        .filter(|(field, about, nth)| {
            // Nothing new when another answer already says it.
            !useful.iter().any(|(other, more, other_nth)| {
                other != field && all_said(about, more) && nth <= other_nth
            })
        })
        .map(|(field, ..)| {
            vec![Test {
                field: *field,
                limit,
            }]
        })
        .collect();
    for choice in choices_of(spec) {
        way.extend(step_for(choice, limit, |theme| Field::Near(vec![theme], 1)));
    }
    way
}

/// Any of these themes. `None` = that cannot be read from the answers, or not
/// worth it.
fn step_for(mut choice: u32, limit: u8, as_field: impl Fn(Fact) -> Field) -> Option<Step> {
    let mut step = vec![];
    let single = (1..32).map(|id| 1 << id);
    for some in [GAS_GIANTS, ICE_GIANTS].into_iter().chain(single) {
        if choice & some != some {
            continue;
        }
        if let Some(field) = FIELDS.iter().position(|f| *f == as_field(Theme(some))) {
            step.push(Test { field, limit });
            choice &= !some;
        }
    }
    (choice == 0 && (1..=8).contains(&step.len())).then_some(step)
}

/// A system that must be close to another one is not far from the start either.
/// Files know only how far it is from the start, so links become such limits.
fn with_limits(cards: &[SystemCard]) -> Vec<SystemCard> {
    let mut most: Vec<f64> = cards
        .iter()
        .map(|card| {
            let far = |v: &SystemSpec| v.max_distance.unwrap_or(f64::INFINITY);
            match card.start {
                true => 0.0,
                false => card.variants.iter().map(far).fold(0.0, f64::max),
            }
        })
        .collect();
    // One card can be limited through several others.
    for _ in cards {
        for (from, card) in cards.iter().enumerate() {
            for link in card.links.iter().filter(|link| link.to < cards.len()) {
                let far = link.max_distance.unwrap_or(f64::INFINITY);
                most[link.to] = most[link.to].min(most[from] + far);
                most[from] = most[from].min(most[link.to] + far);
            }
        }
    }
    let mut cards = cards.to_vec();
    for (card, most) in cards.iter_mut().zip(most) {
        for spec in card.variants.iter_mut().filter(|_| most.is_finite()) {
            spec.max_distance = Some(spec.max_distance.map_or(most, |own| own.min(most)));
        }
    }
    cards
}
fn limit_for(max_distance: Option<f64>) -> u8 {
    let far_enough = |most| STEPS.iter().position(|step| most <= *step);
    max_distance.and_then(far_enough).unwrap_or(STEPS.len() - 1) as u8
}

impl Sieve {
    pub fn new(cards: &[SystemCard]) -> Self {
        let cards = &with_limits(cards)[..];
        let mut ways: Vec<Vec<Way>> = vec![];
        for card in cards {
            ways.push(if card.start {
                card.variants.iter().map(start_way).collect()
            } else {
                let mut kinds: Vec<(&SystemSpec, Option<StarKind>)> = vec![];
                for spec in &card.variants {
                    if spec.stars.is_empty() {
                        kinds.push((spec, None));
                    }
                    kinds.extend(spec.stars.iter().map(|star| (spec, Some(*star))));
                }
                // Two systems may also be one of each kind.
                let count = if kinds.len() == 1 { card.count } else { 1 };
                kinds
                    .into_iter()
                    .map(|(spec, star)| near_way(spec, star, count))
                    .collect()
            });
        }
        // Cards that ask for the same kind of star need different stars.
        for (field, known) in FIELDS.iter().enumerate() {
            let Field::Near(about, 2) = known else {
                continue;
            };
            let mut limits: Vec<u8> = cards
                .iter()
                .filter(|card| !card.start && card.variants.len() == 1)
                .filter(|card| matches!(card.variants[0].stars[..], [s] if about[..] == [Star(s)]))
                .map(|card| limit_for(card.variants[0].max_distance))
                .collect();
            limits.sort();
            if let Some(limit) = limits.get(1) {
                let limit = *limit;
                ways.push(vec![vec![vec![Test { field, limit }]]]);
            }
        }
        // An empty way is always open.
        ways.retain(|ways| ways.iter().all(|way| !way.is_empty()));
        let mut fields: Vec<usize> = ways
            .iter()
            .flatten()
            .flatten()
            .flatten()
            .map(|test| test.field)
            .collect();
        fields.sort();
        fields.dedup();
        Self {
            fields,
            cards: ways,
        }
    }

    /// Seeds are read by whole groups of 64: these are the first one and the end
    /// for `count` seeds of a block from `first` on.
    fn groups(first: usize, count: usize) -> (usize, usize) {
        let end = (first + count).div_ceil(64) * 64;
        (first / 64 * 64, end.min(BLOCK))
    }

    /// Which parts of a file it needs about seeds of one block, as places and
    /// lengths. `first` is counted from the beginning of the block.
    pub fn parts(&self, first: usize, count: usize) -> Vec<(usize, usize)> {
        let (from, end) = Self::groups(first, count);
        let places = places(BLOCK);
        self.fields
            .iter()
            .map(|field| {
                let bits = FIELDS[*field].bits();
                (
                    MARK + places[*field] + from * bits / 8,
                    (end - from) * bits / 8,
                )
            })
            .collect()
    }

    /// Seeds that are worth looking at, counted from the beginning of the block;
    /// `data` are the parts one after another.
    pub fn sift(&self, first: usize, count: usize, data: &[u8]) -> Vec<usize> {
        let (from, end) = Self::groups(first, count);
        let words = (end - from).div_ceil(64);
        let mut parts: Vec<&[u8]> = vec![];
        let mut rest = data;
        for (_, length) in self.parts(first, count) {
            let (part, after) = rest.split_at(length);
            parts.push(part);
            rest = after;
        }
        // One bit for each seed.
        let mut good = vec![!0_u64; words];
        for card in &self.cards {
            let mut card_good = vec![0; words];
            for way in card {
                let mut way_good = vec![!0; words];
                for step in way {
                    let mut step_good = vec![0; words];
                    for test in step {
                        let i = self.fields.binary_search(&test.field).unwrap();
                        test.add(parts[i], &mut step_good);
                    }
                    for (all, some) in way_good.iter_mut().zip(step_good) {
                        *all &= some;
                    }
                }
                for (any, some) in card_good.iter_mut().zip(way_good) {
                    *any |= some;
                }
            }
            for (all, some) in good.iter_mut().zip(card_good) {
                *all &= some;
            }
        }
        let mut seeds = vec![];
        for (word, mut bits) in good.into_iter().enumerate() {
            while bits != 0 {
                seeds.push(from + word * 64 + bits.trailing_zeros() as usize);
                bits &= bits - 1;
            }
        }
        seeds.retain(|seed| (first..first + count).contains(seed));
        seeds
    }
}

impl Test {
    /// Adds the seeds whose answer is good.
    fn add(&self, answers: &[u8], seeds: &mut [u64]) {
        match FIELDS[self.field].bits() {
            1 => {
                for (seeds, answers) in seeds.iter_mut().zip(answers.chunks(8)) {
                    for (i, byte) in answers.iter().enumerate() {
                        *seeds |= (*byte as u64) << (8 * i);
                    }
                }
            }
            4 => {
                // Two seeds in a byte.
                let good: [u8; 256] = std::array::from_fn(|byte| {
                    let is = |answer| (answer <= self.limit as usize) as u8;
                    is(byte % 16) | is(byte / 16) << 1
                });
                for (seeds, answers) in seeds.iter_mut().zip(answers.chunks(32)) {
                    for (i, byte) in answers.iter().enumerate() {
                        *seeds |= (good[*byte as usize] as u64) << (2 * i);
                    }
                }
            }
            _ => {
                for (seeds, answers) in seeds.iter_mut().zip(answers.chunks(64)) {
                    for (i, byte) in answers.iter().enumerate() {
                        *seeds |= ((*byte >= self.limit) as u64) << i;
                    }
                }
            }
        }
    }
}
