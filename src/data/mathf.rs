//! Mathf of Unity: everything is computed in double precision and only the
//! result is rounded. The functions of `f32` sometimes round differently, and not
//! in the same way in Windows and in a browser. That would be enough to choose
//! other places for veins than the game does.

pub fn pow(x: f32, exponent: f32) -> f32 {
    (x as f64).powf(exponent as f64) as f32
}
/// Natural logarithm.
pub fn log(x: f32) -> f32 {
    (x as f64).ln() as f32
}
pub fn sin(x: f32) -> f32 {
    (x as f64).sin() as f32
}
pub fn cos(x: f32) -> f32 {
    (x as f64).cos() as f32
}
pub fn asin(x: f32) -> f32 {
    (x as f64).asin() as f32
}
pub fn acos(x: f32) -> f32 {
    (x as f64).acos() as f32
}
pub fn atan2(y: f32, x: f32) -> f32 {
    (y as f64).atan2(x as f64) as f32
}
