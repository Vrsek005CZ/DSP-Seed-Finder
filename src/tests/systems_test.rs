#[cfg(test)]
pub mod tests {
    use std::cell::Cell;

    use crate::data::enums::{SpectrType, StarType, VeinType};
    use crate::data::game_desc::GameDesc;
    use crate::data::planet::Planet;
    use crate::data::random::DspRandom;
    use crate::data::star_planets::StarWithPlanets;
    use crate::systems::{Need, PlanetSpec, Query, Resource, StarKind, SystemCard, SystemSpec};
    use crate::worldgen::galaxy_gen::create_galaxy;
    use rayon::prelude::*;

    // The search skips whatever it can. Here the same cards are compared with
    // whole galaxies in the plainest possible way, without any shortcuts, and
    // both must agree about every system.

    fn game(resource_multiplier: f32, star_count: usize) -> GameDesc {
        GameDesc {
            star_count,
            resource_multiplier,
            hive_initial_colonize: 1.0,
            hive_max_density: 1.0,
            use_actual_veins: true,
        }
    }

    // ---------- the plain way ----------

    fn amount(planet: &Planet, resource: Resource) -> f64 {
        match resource {
            Resource::Vein(vein) => planet
                .get_actual_veins()
                .iter()
                .filter(|v| v.vein_type == vein)
                .map(|v| v.amount as f64 * if vein == VeinType::Oil { 4e-5 } else { 1.0 })
                .sum(),
            Resource::Gas(id) => planet
                .get_gases()
                .iter()
                .filter(|(item, _)| *item == id)
                .map(|(_, rate)| *rate as f64)
                .sum(),
            Resource::Ocean(id) => (planet.get_theme().water_item_id == id) as i32 as f64,
        }
    }
    fn enough(planets: &[&Planet], need: &Need) -> bool {
        let sum: f64 = planets.iter().map(|p| amount(p, need.resource)).sum();
        sum > 0.0 && sum >= need.least
    }
    fn planet_is(planet: &Planet, spec: &PlanetSpec) -> bool {
        (spec.themes.is_empty() || spec.themes.contains(&planet.get_theme().id))
            && (!spec.tidal || planet.is_tidal_locked())
            && spec.resources.iter().all(|n| enough(&[planet], n))
    }
    fn planets_are(planets: &[Planet], specs: &[PlanetSpec], taken: &mut Vec<usize>) -> bool {
        if taken.len() == specs.len() {
            return true;
        }
        let spec = &specs[taken.len()];
        (0..planets.len()).any(|i| {
            if taken.contains(&i)
                || !planet_is(&planets[i], spec)
                || spec.around.is_some_and(|g| {
                    planets[i].orbit_around.borrow().map(|p| p.index) != Some(taken[g])
                })
            {
                return false;
            }
            taken.push(i);
            let good = planets_are(planets, specs, taken);
            taken.pop();
            good
        })
    }
    fn kind(sp: &StarWithPlanets) -> StarKind {
        use SpectrType::*;
        match (sp.star.star_type, sp.star.get_spectr()) {
            (StarType::BlackHole, _) => StarKind::BlackHole,
            (StarType::NeutronStar, _) => StarKind::NeutronStar,
            (StarType::WhiteDwarf, _) => StarKind::WhiteDwarf,
            (StarType::GiantStar, M | K) => StarKind::RedGiant,
            (StarType::GiantStar, G | F) => StarKind::YellowGiant,
            (StarType::GiantStar, A) => StarKind::WhiteGiant,
            (StarType::GiantStar, _) => StarKind::BlueGiant,
            (_, O) => StarKind::O,
            (_, B) => StarKind::B,
            (_, A) => StarKind::A,
            (_, F) => StarKind::F,
            (_, G) => StarKind::G,
            (_, K) => StarKind::K,
            _ => StarKind::M,
        }
    }
    pub fn system_is(sp: &StarWithPlanets, spec: &SystemSpec) -> bool {
        let planets = sp.get_planets();
        let distance = sp.star.get_position().magnitude();
        let radius = sp.star.get_dyson_radius() as f64;
        (spec.stars.is_empty() || spec.stars.contains(&kind(sp)))
            && distance >= spec.min_distance
            && spec.max_distance.map_or(true, |most| distance <= most)
            && planets.len() >= spec.planet_count
            && !(spec.exact_count && spec.planet_count > 0 && planets.len() != spec.planet_count)
            && sp.star.get_luminosity() >= spec.luminosity as f32
            && radius >= (spec.dyson_radius * 40000.0).round()
            && planets
                .iter()
                .filter(|p| ((p.get_sun_distance() * 40000.0) as f64) < radius)
                .count()
                >= spec.in_dyson
            && planets.iter().filter(|p| p.is_tidal_locked()).count() >= spec.tidal
            && spec
                .max_hives
                .map_or(true, |most| sp.star.get_initial_hive_count() <= most)
            && spec
                .resources
                .iter()
                .all(|n| enough(&planets.iter().collect::<Vec<_>>(), n))
            && planets_are(planets, &spec.planets, &mut vec![])
    }
    /// Can every card have its own systems?
    fn all_have(cards: &[(Vec<usize>, usize)], used: &mut Vec<usize>) -> bool {
        let Some(((stars, count), rest)) = cards.split_first() else {
            return true;
        };
        if *count == 0 {
            return all_have(rest, used);
        }
        stars.iter().enumerate().any(|(i, star)| {
            if used.contains(star) {
                return false;
            }
            used.push(*star);
            // One card takes its stars in order.
            let mut next = vec![(stars[i + 1..].to_vec(), count - 1)];
            next.extend_from_slice(rest);
            let good = all_have(&next, used);
            used.pop();
            good
        })
    }

    // ---------- random cards ----------

    pub struct Dice(pub DspRandom);
    impl Dice {
        pub fn chance(&mut self, p: f64) -> bool {
            self.0.next_f64() < p
        }
        pub fn below(&mut self, n: usize) -> usize {
            (self.0.next_f64() * n as f64) as usize % n
        }
        fn need(&mut self, whole: bool, infinite: bool) -> Need {
            use VeinType::*;
            let veins = [
                Iron, Copper, Silicium, Titanium, Stone, Coal, Oil, Fireice, Diamond, Fractal,
                Crysrub, Grat, Bamboo, Mag,
            ];
            let resource = match self.below(20) {
                0 => Resource::Gas(1011),
                1 => Resource::Gas(1120),
                2 => Resource::Gas(1121),
                3 => Resource::Ocean(1000),
                4 => Resource::Ocean(1116),
                _ => Resource::Vein(veins[self.below(veins.len())]),
            };
            let size = self.0.next_f64() * if whole { 2.0 } else { 1.0 };
            let least = if self.chance(0.5) {
                0.0
            } else {
                match resource {
                    Resource::Ocean(_) => 0.0,
                    Resource::Gas(_) => size * 0.8,
                    Resource::Vein(Oil) => size * 5.0,
                    Resource::Vein(_) if infinite => (size * 300.0).round(),
                    Resource::Vein(_) => (size * 2e7).round(),
                }
            };
            Need { resource, least }
        }
        fn planets(&mut self, infinite: bool) -> Vec<PlanetSpec> {
            let mut out: Vec<PlanetSpec> = vec![];
            for _ in 0..self.below(4) {
                let giants: Vec<usize> = (0..out.len())
                    .filter(|i| out[*i].themes == [2, 3, 4, 5, 21])
                    .collect();
                let mut spec = PlanetSpec {
                    tidal: self.chance(0.15),
                    ..Default::default()
                };
                if !giants.is_empty() && self.chance(0.6) {
                    spec.tidal = false;
                    spec.around = Some(giants[self.below(giants.len())]);
                } else if self.chance(0.35) {
                    spec.tidal = false;
                    spec.themes = vec![2, 3, 4, 5, 21];
                }
                if spec.themes.is_empty() {
                    if self.chance(0.4) {
                        spec.themes = (0..3).map(|_| 6 + self.below(20) as i32).collect();
                    }
                    if self.chance(0.5) {
                        spec.resources = vec![self.need(false, infinite)];
                    }
                }
                out.push(spec);
            }
            out
        }
        fn system(&mut self, infinite: bool) -> SystemSpec {
            use StarKind::*;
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
            let count = if self.chance(0.6) { 0 } else { 1 };
            let mut spec = SystemSpec {
                planets: self.planets(infinite),
                ..Default::default()
            };
            if self.chance(0.6) {
                spec.stars = (0..1 + self.below(4))
                    .map(|_| kinds[self.below(14)])
                    .collect();
            }
            if self.chance(0.4) {
                spec.max_distance = Some(5.0 + self.below(30) as f64);
            }
            if self.chance(0.15) {
                spec.min_distance = self.below(12) as f64;
            }
            for _ in 0..self.below(3) {
                spec.resources.push(self.need(true, infinite));
            }
            if count > 0 {
                spec.planet_count = 1 + self.below(5);
                spec.exact_count = self.chance(0.3);
            }
            if self.chance(0.1) {
                spec.luminosity = (self.0.next_f64() * 2500.0).round() / 1000.0;
            }
            if self.chance(0.1) {
                spec.dyson_radius = (self.0.next_f64() * 200.0).round() / 100.0;
            }
            if self.chance(0.1) {
                spec.in_dyson = 1;
            }
            if self.chance(0.1) {
                spec.tidal = 1 + self.below(2);
            }
            if self.chance(0.15) {
                spec.max_hives = Some(self.below(2) as i32);
            }
            spec
        }
        pub fn cards(&mut self, infinite: bool) -> Vec<SystemCard> {
            (0..1 + self.below(3))
                .map(|i| SystemCard {
                    start: i == 0 && self.chance(0.3),
                    count: 1 + self.below(6) / 4,
                    variants: (0..1 + self.below(5) / 4)
                        .map(|_| {
                            let mut spec = self.system(infinite);
                            if i == 0 {
                                spec.max_distance = None;
                            }
                            spec
                        })
                        .collect(),
                })
                .collect()
        }
    }

    fn compare(rounds: i32, seeds: i32, resource_multiplier: f32, star_count: usize) {
        let game = game(resource_multiplier, star_count);
        let mut dice = Dice(DspRandom::new(20261230));
        let queries: Vec<(Vec<SystemCard>, Query)> = (0..rounds)
            .map(|_| {
                let mut cards = dice.cards(game.is_infinite_resource());
                for card in &mut cards {
                    if card.start {
                        card.count = 1;
                    }
                }
                (cards.clone(), Query::new(cards))
            })
            .collect();
        let totals = (0..seeds)
            .into_par_iter()
            .map(|n| {
                let seed = (n * 7919 + 57) % 100_000_000;
                let habitable_count = Cell::new(0);
                let galaxy = create_galaxy(seed, &game, &habitable_count);
                let mut found = 0;
                let mut systems = 0;
                for (cards, query) in &queries {
                    let plain: Vec<(Vec<usize>, usize)> = cards
                        .iter()
                        .map(|card| {
                            let stars = galaxy
                                .stars
                                .iter()
                                .filter(|sp| card.start == sp.star.is_birth())
                                .filter(|sp| card.variants.iter().any(|v| system_is(sp, v)))
                                .map(|sp| sp.star.index)
                                .collect();
                            (stars, card.count)
                        })
                        .collect();
                    let matches = query.matches(seed, &game);
                    for ((stars, _), m) in plain.iter().zip(&matches) {
                        assert_eq!(stars, &m.all, "seed {seed}: {cards:?}");
                        systems += stars.len();
                    }
                    let good = all_have(&plain, &mut vec![]);
                    assert_eq!(good, query.found(seed, &game), "seed {seed}: {cards:?}");
                    found += good as usize;
                    // Every card got its own systems.
                    let mut used: Vec<usize> = vec![];
                    for (m, card) in matches.iter().zip(cards) {
                        assert_eq!(m.taken.len(), if good { card.count } else { 0 });
                        for star in &m.taken {
                            assert!(m.all.contains(star) && !used.contains(star));
                            used.push(*star);
                        }
                    }
                }
                (found, systems)
            })
            .reduce(|| (0, 0), |a, b| (a.0 + b.0, a.1 + b.1));
        println!(
            "{rounds} searches, {seeds} seeds: {} found, {} systems",
            totals.0, totals.1
        );
        // It would prove nothing if hardly anything was ever found.
        assert!(totals.0 as i32 > rounds * seeds / 100);
        assert!((totals.0 as i32) < rounds * seeds * 9 / 10);
    }

    #[test]
    fn finds_what_the_plain_way_finds() {
        compare(400, 60, 1.0, 64);
    }
    #[test]
    fn with_infinite_resources() {
        compare(200, 40, 100.0, 40);
    }
    #[test]
    fn with_rare_resources() {
        compare(200, 40, 0.1, 64);
    }

    /// A longer run: cargo test --release many_galaxies -- --ignored --nocapture
    #[test]
    #[ignore]
    fn many_galaxies() {
        compare(400, 300, 1.0, 64);
    }
}
