/// Everything is calculated modulo this number, 2^31 - 1.
const M: u64 = i32::MAX as u64;
const START: i32 = 161803398;
/// So many numbers can be given before the state has to be set up.
const DIRECT: usize = 32;

/// The generator of random numbers that the game uses.
///
/// Its state takes long to set up, but most generators give only a few numbers
/// and are thrown away. All that the state is made of are differences modulo M,
/// so every number is a linear function of the seed and the first ones can be
/// calculated directly.
#[derive(Debug, Clone)]
pub enum DspRandom {
    Direct {
        seed: i32,
        start: Start,
        /// How many numbers have been given.
        given: usize,
    },
    Long(State),
}

/// What the numbers are calculated from.
#[derive(Debug, Clone, Copy)]
pub struct Start {
    /// The seed as the generator sees it, modulo M.
    value: u32,
    /// Large seeds overflow in two places. The game does not mind, and each
    /// overflow shifts the numbers in its own way: one bit for each of them.
    wraps: usize,
}

/// Lines `value * by + add` modulo M; one `add` for each kind of `wraps`.
struct Lines {
    /// The numbers that the generator gives.
    by: [u32; DIRECT],
    add: [[u32; DIRECT]; 4],
    /// Where the overflows happen: the other side of the two subtractions.
    first: (u32, u32),
    second: (u32, u32),
}
static LINES: Lines = lines();

#[inline]
fn on_line(value: u32, by: u32, add: u32) -> i32 {
    reduce(value as u64 * by as u64 + add as u64)
}
/// Modulo M.
#[inline]
fn reduce(x: u64) -> i32 {
    let x = (x & M) + (x >> 31);
    let x = ((x & M) + (x >> 31)) as u32;
    // It may still be M or a little more; anything less wraps to a large number.
    x.min(x.wrapping_sub(M as u32)) as i32
}
/// Follows the set-up below with (seed, 1, first overflow, second overflow)
/// instead of numbers.
const fn lines() -> Lines {
    type Mix = [u64; 4];
    const fn less(a: Mix, b: Mix) -> Mix {
        [
            (a[0] + M - b[0]) % M,
            (a[1] + M - b[1]) % M,
            (a[2] + M - b[2]) % M,
            (a[3] + M - b[3]) % M,
        ]
    }
    let mut state: [Mix; 56] = [[0; 4]; 56];
    let mut num1: Mix = [1, 0, 0, 0];
    let mut num2: Mix = [0, 1, 0, 0];
    state[55] = num1;
    let mut i = 1;
    while i < 55 {
        let at = 21 * i % 55;
        state[at] = num2;
        num2 = less(num1, num2);
        num1 = state[at];
        i += 1;
    }
    let first = (state[24][0] as u32, state[24][1] as u32);
    let mut second = first;
    let mut round = 0;
    while round < 4 {
        let mut i = 1;
        while i < 56 {
            if round == 0 && i == 55 {
                second = (state[31][0] as u32, state[31][1] as u32);
            }
            state[i] = less(state[i], state[1 + (i + 30) % 55]);
            if round == 0 && i == 24 {
                state[24][2] += M - 2;
            }
            if round == 0 && i == 55 {
                state[55][3] += 2;
            }
            i += 1;
        }
        round += 1;
    }
    let mut lines = Lines {
        by: [0; DIRECT],
        add: [[0; DIRECT]; 4],
        first,
        second,
    };
    let mut n = 0;
    while n < DIRECT {
        let at = n % 55 + 1;
        state[at] = less(state[at], state[(n + 31) % 55 + 1]);
        let m = state[at];
        lines.by[n] = m[0] as u32;
        lines.add[0][n] = m[1] as u32;
        lines.add[1][n] = ((m[1] + m[2]) % M) as u32;
        lines.add[2][n] = ((m[1] + m[3]) % M) as u32;
        lines.add[3][n] = ((m[1] + m[2] + m[3]) % M) as u32;
        n += 1;
    }
    lines
}

impl Start {
    /// `None` = a seed that is too special; there are only a few of them.
    #[inline]
    fn new(seed: i32) -> Option<Self> {
        let start = START - seed.abs();
        if start >= 0 {
            return Some(Self {
                value: start as u32,
                wraps: 0,
            });
        }
        let value = (start + i32::MAX) as u32;
        const MOST: i64 = i32::MAX as i64;
        let first = on_line(value, LINES.first.0, LINES.first.1) as i64 - start as i64;
        let second = start as i64 - on_line(value, LINES.second.0, LINES.second.1) as i64;
        // Here the results are not between 0 and M - 1 as all the others.
        if matches!(first - MOST, 0 | 1) || matches!(second + MOST, -1 | -2) {
            return None;
        }
        Some(Self {
            value,
            wraps: (first > MOST) as usize | ((second < -MOST - 1) as usize) << 1,
        })
    }
    #[inline]
    fn number(&self, n: usize) -> i32 {
        on_line(self.value, LINES.by[n], LINES.add[self.wraps][n])
    }
}

/// What the game itself works with. Each number is the difference of the one 55
/// before it and another one, so they are calculated 55 at a time.
#[derive(Debug, Clone)]
pub struct State {
    /// From 1 up.
    numbers: [i32; 56],
    given: usize,
    /// How far ahead the other number is; it is 31, as it should be, or 21.
    ahead: usize,
}

#[inline]
fn less(a: i32, b: i32) -> i32 {
    let c = a.wrapping_sub(b);
    if c < 0 {
        c + i32::MAX
    } else {
        c
    }
}

impl State {
    fn new(seed: i32) -> Self {
        let mut numbers = [0; 56];
        let mut num1 = START - seed.abs();
        numbers[55] = num1;
        let mut num2 = 1;
        let mut index2 = 0;
        for _ in 1..55 {
            index2 += 21;
            if index2 >= 55 {
                index2 -= 55;
            }
            numbers[index2] = num2;
            num2 = less(num1, num2);
            num1 = numbers[index2]
        }
        let mut state = Self {
            numbers,
            given: 55,
            ahead: 31,
        };
        for _ in 1..5 {
            state.go_on();
        }
        state
    }

    /// Replaces the numbers with the next 55.
    fn go_on(&mut self) {
        let numbers = &mut self.numbers;
        let turn = 56 - self.ahead;
        for i in 1..turn {
            numbers[i] = less(numbers[i], numbers[i + self.ahead]);
        }
        for i in turn..56 {
            numbers[i] = less(numbers[i], numbers[i + 1 - turn]);
        }
    }
    #[inline]
    fn next(&mut self) -> i32 {
        if self.given == 55 {
            self.go_on();
            self.given = 0;
        }
        self.given += 1;
        self.numbers[self.given]
    }
}

#[inline]
fn sample(num: i32) -> f64 {
    (num as f64) * (1.0 / (i32::MAX as f64))
}

impl DspRandom {
    #[inline]
    pub fn new(seed: i32) -> Self {
        match Start::new(seed) {
            Some(start) => Self::Direct {
                seed,
                start,
                given: 0,
            },
            None => Self::Long(State::new(seed)),
        }
    }

    pub fn new_system_random(seed: i32) -> Self {
        // Somehow System.Random mistyped inextp
        // https://github.com/dotnet/runtime/issues/23198
        Self::Long(State {
            ahead: 21,
            ..State::new(seed)
        })
    }

    /// The first numbers of a new generator, when no more are needed.
    #[inline]
    pub fn first<const N: usize>(seed: i32) -> [f64; N] {
        const { assert!(N <= DIRECT) };
        match Start::new(seed) {
            Some(start) => {
                // Written so that several numbers are calculated at once.
                let add = &LINES.add[start.wraps];
                let mut x = [0; N];
                for n in 0..N {
                    x[n] = start.value as u64 * LINES.by[n] as u64 + add[n] as u64;
                }
                x.map(|x| sample(reduce(x)))
            }
            None => {
                let mut state = State::new(seed);
                std::array::from_fn(|_| sample(state.next()))
            }
        }
    }

    #[inline]
    fn sample(&mut self) -> f64 {
        match self {
            Self::Direct { start, given, .. } if *given < DIRECT => {
                let num = start.number(*given);
                *given += 1;
                sample(num)
            }
            Self::Direct { .. } => self.set_up(),
            Self::Long(state) => sample(state.next()),
        }
    }
    /// Sets up the state and goes on with the next number.
    #[cold]
    #[inline(never)]
    fn set_up(&mut self) -> f64 {
        if let Self::Direct { seed, given, .. } = *self {
            let mut state = State::new(seed);
            for _ in 0..given {
                state.next();
            }
            *self = Self::Long(state);
        }
        self.sample()
    }

    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        self.sample()
    }

    #[inline]
    pub fn next_f32(&mut self) -> f32 {
        self.sample() as f32
    }

    #[inline]
    pub fn next_i32(&mut self, max_value: i32) -> i32 {
        if max_value <= 1 {
            0
        } else {
            (self.sample() * (max_value as f64)) as i32
        }
    }

    #[inline]
    pub fn next_usize(&mut self) -> usize {
        (self.sample() * (i32::MAX as f64)) as usize
    }

    #[inline]
    pub fn next_seed(&mut self) -> i32 {
        as_seed(self.sample())
    }
}

/// A random number as the seed of another generator.
#[inline]
pub fn as_seed(sample: f64) -> i32 {
    (sample * (i32::MAX as f64)) as i32
}
