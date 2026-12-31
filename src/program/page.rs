//! The page is inside of the program; there is no server.
use std::borrow::Cow;
use wry::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use wry::http::Response;

pub const SCHEME: &str = "dsp";

/// Made by build.rs.
static FILES: &[(&str, &[u8])] = include!(concat!(env!("OUT_DIR"), "/page.rs"));

pub fn answer(path: &str) -> Response<Cow<'static, [u8]>> {
    let name = match path.trim_start_matches('/') {
        "" => "index.html",
        name => name,
    };
    let response = Response::builder().header(CACHE_CONTROL, "no-store");
    match FILES.iter().find(|(file, _)| *file == name) {
        Some((_, bytes)) => response
            .header(CONTENT_TYPE, kind(name))
            .body(Cow::Borrowed(*bytes)),
        None => response.status(404).body(Cow::default()),
    }
    .unwrap()
}

fn kind(name: &str) -> &'static str {
    match name.rsplit('.').next() {
        Some("html") => "text/html",
        Some("js") => "text/javascript",
        Some("css") => "text/css",
        Some("wasm") => "application/wasm",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("ico") => "image/x-icon",
        _ => "application/octet-stream",
    }
}

/// Nothing else may be opened in the window, such as a file dropped on it.
pub fn is_own(url: &str) -> bool {
    let own = [
        format!("{SCHEME}://localhost/"),
        format!("http://{SCHEME}.localhost/"),
        "about:blank".into(),
    ];
    own.iter().any(|own| url.starts_with(own.as_str()))
}
