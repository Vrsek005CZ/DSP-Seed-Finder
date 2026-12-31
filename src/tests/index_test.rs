#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use crate::data::enums::VeinType;
    use crate::data::game_desc::GameDesc;
    use crate::data::random::DspRandom;
    use crate::index::{file_size, mark, prepare, Block, Sieve, BLOCK};
    use crate::systems::{Need, PlanetSpec, Query, Resource, StarKind, SystemCard, SystemSpec};
    use crate::tests::systems_test::tests::{system_is, Dice};
    use crate::worldgen::galaxy_gen::create_galaxy;
    use rayon::prelude::*;

    const GAME: GameDesc = GameDesc {
        star_count: 64,
        resource_multiplier: 1.0,
        hive_initial_colonize: 1.0,
        hive_max_density: 1.0,
        use_actual_veins: true,
    };

    /// A file with answers only about these seeds; it is always of block 73.
    struct File(Block);
    const FIRST: usize = 73 * BLOCK;
    impl File {
        fn new(first: usize, count: usize) -> Self {
            let mut block = Block::new(73);
            let step = 64;
            let pieces: Vec<Vec<u8>> = (0..count.div_ceil(step))
                .into_par_iter()
                .map(|i| prepare(FIRST + first + i * step, step))
                .collect();
            for (i, piece) in pieces.iter().enumerate() {
                block.put(FIRST + first + i * step, piece);
            }
            Self(block)
        }
        fn sift(&self, sieve: &Sieve, first: usize, count: usize) -> Vec<usize> {
            let mut data = vec![];
            for (at, length) in sieve.parts(first, count) {
                data.extend_from_slice(&self.0.bytes()[at..at + length]);
            }
            sieve.sift(first, count, &data)
        }
    }

    fn card(spec: SystemSpec, count: usize) -> SystemCard {
        SystemCard {
            start: false,
            count,
            variants: vec![spec],
            links: vec![],
        }
    }

    /// Without amounts the answers are not only good enough, but exact.
    #[test]
    fn simple_answers_are_exact() {
        use Resource::*;
        use StarKind::*;
        let (first, count) = (123_456, 1200);
        let file = File::new(first / 64 * 64, count + 128);
        let mut cards = vec![];
        let near = |stars: &[StarKind], distance: Option<f64>| SystemSpec {
            stars: stars.to_vec(),
            max_distance: distance,
            ..Default::default()
        };
        let has = |resource| Need {
            resource,
            least: 0.0,
        };
        for distance in [Some(3.0), Some(6.0), Some(9.0), Some(14.0), None] {
            for star in [
                O, B, A, F, G, K, M, BlueGiant, RedGiant, WhiteDwarf, BlackHole,
            ] {
                cards.push(card(near(&[star], distance), 1));
            }
            cards.push(card(near(&[O, B], distance), 1));
            cards.push(card(near(&[NeutronStar, BlackHole], distance), 1));
            cards.push(card(near(&[O], distance), 2));
            cards.push(card(near(&[WhiteDwarf], distance), 2));
            for n in [5, 6] {
                let mut spec = near(&[], distance);
                spec.planet_count = n;
                cards.push(card(spec.clone(), 1));
                spec.stars = vec![O];
                cards.push(card(spec, 1));
            }
            for n in [1, 2, 3] {
                let mut spec = near(&[], distance);
                spec.tidal = n;
                cards.push(card(spec, 1));
            }
            for themes in [
                vec![8],
                vec![13],
                vec![25],
                vec![4, 5],
                vec![2, 3, 21],
                vec![9, 13, 23],
            ] {
                let mut spec = near(&[], distance);
                spec.planets = vec![PlanetSpec {
                    themes,
                    ..Default::default()
                }];
                cards.push(card(spec, 1));
            }
            for resource in [
                Vein(VeinType::Coal),
                Vein(VeinType::Oil),
                Vein(VeinType::Fireice),
                Vein(VeinType::Mag),
                Gas(1011),
                Gas(1121),
                Ocean(1000),
                Ocean(1116),
            ] {
                let mut spec = near(&[], distance);
                spec.resources = vec![has(resource)];
                cards.push(card(spec.clone(), 1));
                spec.stars = vec![O];
                cards.push(card(spec, 1));
            }
            let mut spec = near(&[], distance);
            spec.resources = vec![has(Vein(VeinType::Grat)), has(Ocean(1116))];
            cards.push(card(spec, 1));
        }
        let start = |spec: SystemSpec| SystemCard {
            start: true,
            count: 1,
            variants: vec![spec],
            links: vec![],
        };
        let giant = PlanetSpec {
            themes: vec![2, 3, 4, 5, 21],
            ..Default::default()
        };
        let moon = PlanetSpec {
            around: Some(0),
            ..Default::default()
        };
        for n in 1..=2 {
            cards.push(start(SystemSpec {
                tidal: n,
                ..Default::default()
            }));
            let mut planets = vec![giant.clone()];
            planets.extend(vec![moon.clone(); n + 1]);
            cards.push(start(SystemSpec {
                planets,
                ..Default::default()
            }));
        }
        for themes in [vec![4, 5], vec![2, 3, 21], vec![9], vec![17, 12], vec![24]] {
            cards.push(start(SystemSpec {
                planets: vec![PlanetSpec {
                    themes,
                    ..Default::default()
                }],
                ..Default::default()
            }));
        }

        // Everything except whether veins that can be there really are.
        let good: Vec<Vec<bool>> = (first..first + count)
            .into_par_iter()
            .map(|seed| {
                let habitable_count = Cell::new(0);
                let galaxy = create_galaxy((FIRST + seed) as i32, &GAME, &habitable_count);
                let is = |card: &SystemCard| {
                    let mut spec = card.variants[0].clone();
                    let veins: Vec<VeinType> = spec
                        .resources
                        .iter()
                        .filter_map(|n| match n.resource {
                            Vein(v) => Some(v),
                            _ => None,
                        })
                        .collect();
                    spec.resources.retain(|n| !matches!(n.resource, Vein(_)));
                    let systems = galaxy
                        .stars
                        .iter()
                        .filter(|sp| sp.star.is_birth() == card.start)
                        .filter(|sp| system_is(sp, &spec))
                        .filter(|sp| veins.iter().all(|v| sp.get_max_vein(v) > 1.0));
                    systems.count() >= card.count
                };
                cards.iter().map(is).collect()
            })
            .collect();
        let mut some = 0;
        for (i, card) in cards.iter().enumerate() {
            let sieve = Sieve::new(std::slice::from_ref(card));
            let plain: Vec<usize> = (0..count)
                .filter(|n| good[*n][i])
                .map(|n| first + n)
                .collect();
            assert_eq!(file.sift(&sieve, first, count), plain, "{card:?}");
            some += (!plain.is_empty() && plain.len() < count) as usize;
        }
        println!("{} cards, {some} of them say something", cards.len());
        assert!(some > cards.len() / 2);
    }

    /// None of the seeds that are skipped is a find.
    fn compare(rounds: usize, first: usize, count: usize, with_links: bool) {
        let file = File::new(first, count);
        let mut dice = Dice(DspRandom::new(20261231 + first as i32));
        let queries: Vec<Vec<SystemCard>> = (0..rounds)
            .map(|_| {
                let mut cards = dice.cards(false);
                for card in &mut cards {
                    let times = 1.0 + dice.below(5) as f64;
                    let specs = card.variants.iter_mut();
                    for need in specs.flat_map(|spec| &mut spec.resources) {
                        need.least *= times;
                    }
                }
                if with_links {
                    dice.links(&mut cards);
                }
                cards
            })
            .collect();
        let totals = queries
            .par_iter()
            .enumerate()
            .map(|(i, cards)| {
                let (sieve, query) = (Sieve::new(cards), Query::new(cards.clone()));
                // Not all begin where the bytes do.
                let (from, n) = (first + i % 100, count - 100 - i % 71);
                let left = file.sift(&sieve, from, n);
                let found = |seed: &usize| query.found((FIRST + seed) as i32, &GAME);
                for seed in from..from + n {
                    if left.binary_search(&seed).is_err() {
                        assert!(!found(&seed), "{seed} was skipped: {cards:?}");
                    }
                }
                // Real veins take long, so only a few of the others are tried.
                let tried = left.len().min(8);
                let finds = left.iter().take(tried).copied().filter(found).count();
                [finds, tried, left.len(), n]
            })
            .reduce(|| [0; 4], |a, b| std::array::from_fn(|i| a[i] + b[i]));
        let [finds, tried, left, all] = totals;
        println!("{left} seeds of {all} are left; {finds} of {tried} were finds");
        assert!(finds > tried / 20);
        assert!(left < all * 3 / 4);
    }

    #[test]
    fn nothing_is_lost() {
        compare(300, 640_000, 2000, false);
    }
    #[test]
    fn nothing_is_lost_with_links() {
        compare(300, 500_000, 2000, true);
    }

    /// A longer run: cargo test --release many_seeds -- --ignored --nocapture
    #[test]
    #[ignore]
    fn many_seeds() {
        compare(1500, 200_000, 16_000, false);
        compare(1500, 200_000, 16_000, true);
    }

    #[test]
    fn pieces_make_a_file() {
        let (first, count) = (BLOCK - 1600, 1600);
        let file = File::new(first, count);
        let bytes = file.0.bytes();
        assert_eq!(bytes.len(), file_size());
        assert_eq!(bytes[..mark(73).len()], mark(73));
        assert_eq!(bytes[file_size() - mark(73).len()..], mark(73));
        assert_ne!(mark(73), mark(72));
        // One large piece is the same as many small ones.
        let mut whole = Block::new(73);
        whole.put(FIRST + first, &prepare(FIRST + first, count));
        assert!(bytes == whole.bytes());
    }
}
