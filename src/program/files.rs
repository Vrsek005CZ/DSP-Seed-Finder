//! Files with prepared answers on the disk; what is in them says index.rs. In a
//! browser files.worker.ts does the same.
use crate::threads::in_background;
use dsp_seed_finder::index::{self, Block, BLOCK};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Seek, SeekFrom, Write};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::FileExt;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::thread;
use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

/// The files have a folder of their own inside of the chosen one.
const FOLDER: &str = "DSP Seed Finder data";
const BLOCKS: usize = 100_000_000 / BLOCK;
/// Seeds that a thread prepares at once.
const PIECE: usize = 1000;

/// Files are not made and deleted at the same time.
static CHANGE: Mutex<()> = Mutex::new(());

fn path_of(folder: &Path, block: usize) -> PathBuf {
    folder.join(index::file_name(block))
}

/// Where the files belong when somebody chooses this folder. If some are already
/// there, it is right as it is.
pub fn place(chosen: PathBuf) -> PathBuf {
    let is_it = chosen.file_name().is_some_and(|name| name == FOLDER)
        || (0..BLOCKS).any(|block| path_of(&chosen, block).exists());
    if is_it {
        return chosen;
    }
    let folder = chosen.join(FOLDER);
    // If it does not work, the page finds out that it is not there.
    let _ = fs::create_dir(&folder);
    folder
}

#[derive(Serialize)]
pub struct Content {
    /// Is the folder there at all?
    found: bool,
    /// Blocks with a finished file.
    ready: Vec<usize>,
    /// Bytes that still fit there; None = not known.
    free: Option<u64>,
}

pub fn look(folder: &Path) -> Content {
    Content {
        found: folder.is_dir(),
        ready: (0..BLOCKS)
            .filter(|&block| is_finished(folder, block).unwrap_or(false))
            .collect(),
        free: free_space(folder),
    }
}

fn is_finished(folder: &Path, block: usize) -> io::Result<bool> {
    let mut file = File::open(path_of(folder, block))?;
    let size = index::file_size() as u64;
    if file.metadata()?.len() != size {
        return Ok(false);
    }
    let mark = index::mark(block);
    for at in [0, size - mark.len() as u64] {
        let mut found = [0; index::MARK];
        file.seek(SeekFrom::Start(at))?;
        file.read_exact(&mut found)?;
        if found != mark {
            return Ok(false);
        }
    }
    Ok(true)
}

fn free_space(folder: &Path) -> Option<u64> {
    let name: Vec<u16> = folder.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0;
    let known =
        unsafe { GetDiskFreeSpaceExW(name.as_ptr(), &mut free, null_mut(), null_mut()) } != 0;
    known.then_some(free)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Done,
    Stopped,
    /// The disk is full.
    Full,
    /// The file could not be written for some other reason.
    Failed,
}

/// Prepares one file. `done` is told from time to time how many of its seeds
/// are finished.
pub fn build(
    folder: &Path,
    block: usize,
    threads: usize,
    stop: &AtomicBool,
    done: impl Fn(usize) + Sync,
) -> Outcome {
    let _change = CHANGE.lock();
    let file = Mutex::new(Block::new(block));
    let next = AtomicUsize::new(0);
    let finished = AtomicUsize::new(0);
    thread::scope(|scope| {
        for _ in 0..threads.max(1) {
            scope.spawn(|| {
                in_background();
                loop {
                    let first = next.fetch_add(PIECE, Ordering::Relaxed);
                    if first >= BLOCK || stop.load(Ordering::Relaxed) {
                        break;
                    }
                    let first = block * BLOCK + first;
                    let piece = index::prepare(first, PIECE);
                    file.lock().unwrap().put(first, &piece);
                    let seeds = finished.fetch_add(PIECE, Ordering::Relaxed) + PIECE;
                    if seeds % (BLOCK / 100) == 0 {
                        done(seeds);
                    }
                }
            });
        }
    });
    if finished.into_inner() < BLOCK {
        return Outcome::Stopped;
    }
    match write(folder, block, file.into_inner().unwrap().bytes()) {
        Ok(()) => Outcome::Done,
        Err(error) => match error.kind() {
            ErrorKind::StorageFull | ErrorKind::QuotaExceeded => Outcome::Full,
            _ => Outcome::Failed,
        },
    }
}

/// The file gets its name only when all of it is on the disk.
fn write(folder: &Path, block: usize, bytes: &[u8]) -> io::Result<()> {
    let path = path_of(folder, block);
    let part = path.with_extension("part");
    let written = File::create(&part)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            file.sync_all()
        })
        .and_then(|()| fs::rename(&part, &path));
    if written.is_err() {
        let _ = fs::remove_file(&part);
    }
    written
}

/// Deletes only what was made here. Is all of it gone?
pub fn delete(folder: &Path) -> bool {
    let _change = CHANGE.lock();
    let mut gone = true;
    for block in 0..BLOCKS {
        let path = path_of(folder, block);
        for path in [path.with_extension("part"), path] {
            if let Err(error) = fs::remove_file(path) {
                gone &= error.kind() == ErrorKind::NotFound;
            }
        }
    }
    if folder.file_name().is_some_and(|name| name == FOLDER) {
        // Unless there is something else in it.
        let _ = fs::remove_dir(folder);
    }
    gone
}

/// Reads parts of the files for one thread.
#[derive(Default)]
pub struct Reader {
    folder: PathBuf,
    /// The last one stays open.
    file: Option<(usize, File)>,
    data: Vec<u8>,
}

impl Reader {
    pub fn new(folder: PathBuf) -> Self {
        Self {
            folder,
            ..Self::default()
        }
    }

    /// Parts of the file with this seed, one after another.
    pub fn read(&mut self, seed: usize, parts: &[(usize, usize)]) -> io::Result<&[u8]> {
        let block = seed / BLOCK;
        if self.file.as_ref().is_none_or(|(open, _)| *open != block) {
            self.file = Some((block, File::open(path_of(&self.folder, block))?));
        }
        let (_, file) = self.file.as_ref().unwrap();
        self.data.resize(parts.iter().map(|(_, length)| length).sum(), 0);
        let mut rest = &mut self.data[..];
        for &(at, length) in parts {
            let (part, after) = rest.split_at_mut(length);
            let mut got = 0;
            while got < length {
                match file.seek_read(&mut part[got..], (at + got) as u64)? {
                    0 => return Err(ErrorKind::UnexpectedEof.into()),
                    n => got += n,
                }
            }
            rest = after;
        }
        Ok(&self.data)
    }
}
