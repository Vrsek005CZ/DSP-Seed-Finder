//! The core of DSP Seed Finder: it generates galaxies as the game does and
//! searches them. The web page and the program for Windows both use it.
pub mod data;
pub mod finder;
pub mod index;
pub mod rules;
pub mod systems;
#[cfg(test)]
mod tests;
pub mod transform_rules;
#[cfg(target_arch = "wasm32")]
mod web;
pub mod worldgen;
