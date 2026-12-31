//! Threads that look through seeds. The page treats them like workers of a
//! browser: see search.worker.ts, which does the same there.
use crate::files::Reader;
use dsp_seed_finder::data::game_desc::GameDesc;
use dsp_seed_finder::finder::Finder;
use dsp_seed_finder::systems::SystemCard;
use serde::{Deserialize, Serialize};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::thread;
use std::time::Instant;
use windows_sys::Win32::System::Power::{
    SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED,
};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, GetCurrentThread, ProcessPowerThrottling, SetProcessInformation,
    SetThreadPriority, PROCESS_POWER_THROTTLING_CURRENT_VERSION,
    PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
    THREAD_PRIORITY_BELOW_NORMAL,
};

#[derive(Deserialize)]
#[serde(untagged)]
pub enum Order {
    /// What to look for.
    Query {
        game: GameDesc,
        cards: Vec<SystemCard>,
    },
    /// Where to look for it. `prepared` = with the help of a file.
    Seeds {
        first: usize,
        count: usize,
        #[serde(default)]
        prepared: bool,
    },
    /// Where the files are.
    Folder { folder: PathBuf },
}

#[derive(Serialize)]
pub struct Answer {
    first: usize,
    count: usize,
    seeds: Vec<i32>,
    /// Milliseconds.
    took: f64,
    /// The file could not be read, so nothing has been searched.
    lost: bool,
}

/// It ends when it is dropped.
pub struct Worker {
    orders: Sender<Order>,
    stop: Arc<AtomicBool>,
}
impl Worker {
    /// `tell` gets None when something went wrong.
    pub fn new(tell: impl Fn(Option<Answer>) + Send + 'static) -> Self {
        let (orders, inbox) = channel();
        let stop = Arc::new(AtomicBool::new(false));
        let stopped = stop.clone();
        thread::spawn(move || {
            in_background();
            let goes_on = || !stopped.load(Ordering::Relaxed);
            let work = AssertUnwindSafe(|| work(inbox, goes_on, &tell));
            if catch_unwind(work).is_err() {
                tell(None);
            }
        });
        Self { orders, stop }
    }
    pub fn order(&self, order: Order) {
        // It fails only after something went wrong, which the page knows.
        let _ = self.orders.send(order);
    }
}
impl Drop for Worker {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

fn work(orders: Receiver<Order>, goes_on: impl Fn() -> bool, tell: impl Fn(Option<Answer>)) {
    let mut finder: Option<Finder> = None;
    let mut files = Reader::default();
    for order in orders {
        match order {
            Order::Query { game, cards } => finder = Some(Finder::new(game, cards)),
            Order::Folder { folder } => files = Reader::new(folder),
            Order::Seeds {
                first,
                count,
                prepared,
            } => {
                let start = Instant::now();
                let finder = finder.as_ref().unwrap();
                let seeds = if prepared {
                    files
                        .read(first, &finder.parts(first, count))
                        .ok()
                        .map(|data| finder.search_prepared(first, count, data, &goes_on))
                } else {
                    Some(finder.search(first, count, &goes_on))
                };
                if goes_on() {
                    tell(Some(Answer {
                        first,
                        count,
                        lost: seeds.is_none(),
                        seeds: seeds.unwrap_or_default(),
                        took: start.elapsed().as_secs_f64() * 1000.0,
                    }));
                }
            }
        }
        if !goes_on() {
            return;
        }
    }
}

/// For a thread that works for minutes: everything else on the computer goes
/// first, and the computer does not fall asleep until the thread ends.
pub fn in_background() {
    unsafe {
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);
        SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED);
    }
}

/// Windows slows down programs whose window is not seen; not this one.
pub fn full_speed() {
    let state = PROCESS_POWER_THROTTLING_STATE {
        Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        StateMask: 0,
    };
    unsafe {
        SetProcessInformation(
            GetCurrentProcess(),
            ProcessPowerThrottling,
            (&raw const state).cast(),
            size_of_val(&state) as u32,
        );
    }
}
