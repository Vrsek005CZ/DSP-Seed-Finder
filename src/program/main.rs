//! The program for Windows: a window with the same page as on the web. Only the
//! search and the preparing of answers run here, directly on the processor.
#![windows_subsystem = "windows"]

mod files;
mod page;
mod threads;

use rfd::{FileDialog, MessageDialog, MessageLevel};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::cell::RefCell;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};
use tao::dpi::{LogicalPosition, LogicalSize};
use tao::event::{Event, StartCause, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop, EventLoopBuilder, EventLoopProxy};
use tao::platform::windows::IconExtWindows;
use tao::window::{Icon, Theme, Window, WindowBuilder};
use threads::{Order, Worker};
use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows};

const NAME: &str = "DSP Seed Finder";
/// The sky of the page, seen before it is drawn.
const SKY: (u8, u8, u8, u8) = (13, 14, 17, 255);

/// What the page asks for, see native.ts. Each question with an `id` gets one
/// answer.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Message {
    /// The page has just been opened. Whatever it wanted before is forgotten.
    Hello,
    /// For a thread, which starts with its first order.
    Order { worker: u32, order: Order },
    End { worker: u32 },
    Choose { id: u32 },
    Look { id: u32, folder: PathBuf },
    Build { id: u32, folder: PathBuf, block: usize, threads: usize },
    Stop,
    Delete { id: u32, folder: PathBuf },
}

/// What only the thread with the window can do.
enum Task {
    /// Something in JSON for the page.
    Tell(String),
    /// Lets the user choose a folder.
    Choose(u32),
}

/// How the other threads reach the page.
#[derive(Clone)]
struct Line(EventLoopProxy<Task>);
impl Line {
    fn tell(&self, what: impl Serialize) {
        let text = serde_json::to_string(&what).unwrap();
        // It fails only when the window is already closed.
        let _ = self.0.send_event(Task::Tell(text));
    }
    fn answer(&self, id: u32, value: impl Serialize) {
        self.tell(json!({ "id": id, "value": value }));
    }
}

struct Program {
    line: Line,
    workers: HashMap<u32, Worker>,
    /// Ends the preparing of a file.
    stop: Arc<AtomicBool>,
}

impl Program {
    fn hear(&mut self, message: Message) {
        let line = self.line.clone();
        match message {
            Message::Hello => {
                self.workers.clear();
                self.stop.store(true, Ordering::Relaxed);
            }
            Message::Order { worker, order } => self
                .workers
                .entry(worker)
                .or_insert_with(|| {
                    Worker::new(move |answer| {
                        line.tell(json!({ "worker": worker, "answer": answer }))
                    })
                })
                .order(order),
            Message::End { worker } => {
                self.workers.remove(&worker);
            }
            Message::Choose { id } => {
                let _ = line.0.send_event(Task::Choose(id));
            }
            Message::Look { id, folder } => {
                thread::spawn(move || line.answer(id, files::look(&folder)));
            }
            Message::Build {
                id,
                folder,
                block,
                threads,
            } => {
                self.stop.store(true, Ordering::Relaxed);
                self.stop = Arc::default();
                let stop = self.stop.clone();
                thread::spawn(move || {
                    let done = |seeds| line.tell(json!({ "id": id, "done": seeds }));
                    line.answer(id, files::build(&folder, block, threads, &stop, done))
                });
            }
            Message::Stop => self.stop.store(true, Ordering::Relaxed),
            Message::Delete { id, folder } => {
                thread::spawn(move || line.answer(id, files::delete(&folder)));
            }
        }
    }
}

/// As large as the page likes it, in the middle of the screen.
fn open_window(events: &EventLoop<Task>) -> Window {
    let screen = events.primary_monitor().map_or(LogicalSize::new(1920.0, 1080.0), |screen| {
        screen.size().to_logical::<f64>(screen.scale_factor())
    });
    let size = LogicalSize::new(
        f64::min(1560.0, screen.width * 0.94),
        f64::min(960.0, screen.height * 0.88),
    );
    WindowBuilder::new()
        .with_title(NAME)
        .with_theme(Some(Theme::Dark))
        .with_background_color(SKY)
        .with_window_icon(Icon::from_resource(1, None).ok())
        .with_inner_size(size)
        .with_min_inner_size(LogicalSize::new(760.0, 480.0))
        .with_position(LogicalPosition::new(
            (screen.width - size.width) / 2.0,
            (screen.height - size.height) * 0.35,
        ))
        .build(events)
        .unwrap()
}

fn open_page(window: &Window, line: &Line) -> wry::Result<WebView> {
    let data = std::env::var_os("LOCALAPPDATA").map(|folder| PathBuf::from(folder).join(NAME));
    let program = RefCell::new(Program {
        line: line.clone(),
        workers: HashMap::new(),
        stop: Arc::default(),
    });
    WebViewBuilder::new_with_web_context(&mut WebContext::new(data))
        .with_custom_protocol(page::SCHEME.into(), |_, request| {
            page::answer(request.uri().path())
        })
        .with_ipc_handler(move |request| {
            if let Ok(message) = serde_json::from_str(request.body()) {
                program.borrow_mut().hear(message);
            }
        })
        .with_navigation_handler(|url| page::is_own(&url))
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_background_color(SKY)
        .with_browser_accelerator_keys(false)
        // The page makes only its middle bigger.
        .with_hotkeys_zoom(false)
        .with_url(format!("{}://localhost/", page::SCHEME))
        .build(window)
        .and_then(|page| {
            // It could be remembered from a version that made everything bigger.
            page.zoom(1.0)?;
            Ok(page)
        })
}

fn choose_folder(id: u32, window: &Window, line: Line) {
    let dialog = FileDialog::new().set_parent(window);
    // The page goes on meanwhile.
    thread::spawn(move || line.answer(id, dialog.pick_folder().map(files::place)));
}

fn main() {
    threads::full_speed();
    let events = EventLoopBuilder::with_user_event().build();
    let line = Line(events.create_proxy());
    let window = open_window(&events);
    let mut page = match open_page(&window, &line) {
        Ok(page) => Some(page),
        Err(error) => {
            MessageDialog::new()
                .set_level(MessageLevel::Error)
                .set_title(NAME)
                .set_description(format!(
                    "The window could not be opened. The program needs Microsoft Edge WebView2, \
                     which is a part of Windows 11. For older Windows it is here:\n\
                     https://developer.microsoft.com/microsoft-edge/webview2\n\n{error}"
                ))
                .show();
            return;
        }
    };
    events.run(move |event, _, flow| match event {
        Event::NewEvents(StartCause::Init) => *flow = ControlFlow::Wait,
        Event::UserEvent(Task::Tell(what)) => {
            if let Some(page) = &page {
                let script = format!("dispatchEvent(new CustomEvent('program',{{detail:{what}}}))");
                let _ = page.evaluate_script(&script);
            }
        }
        Event::UserEvent(Task::Choose(id)) => choose_folder(id, &window, line.clone()),
        Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } => {
            // The page gets a moment to save what it has found.
            window.set_visible(false);
            if let Some(page) = &page {
                let _ = page.load_url("about:blank");
            }
            *flow = ControlFlow::WaitUntil(Instant::now() + Duration::from_millis(400));
        }
        Event::NewEvents(StartCause::ResumeTimeReached { .. }) => {
            page = None;
            *flow = ControlFlow::Exit;
        }
        _ => {}
    })
}
