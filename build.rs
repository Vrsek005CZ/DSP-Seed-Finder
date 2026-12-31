//! Puts the page, the icon and the version into the program for Windows. Nothing
//! is done for the web page and for tests.

#[cfg(not(feature = "program"))]
fn main() {
    println!("cargo::rerun-if-changed=build.rs");
}

#[cfg(feature = "program")]
fn main() {
    use std::path::{Path, PathBuf};

    /// `npm run build:program` puts the page here first.
    const PAGE: &str = "target/page";

    fn list(folder: &Path, files: &mut Vec<PathBuf>) {
        for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_dir() {
                list(&path, files);
            } else {
                files.push(path);
            }
        }
    }

    println!("cargo::rerun-if-changed=build.rs");
    println!("cargo::rerun-if-changed={PAGE}");
    let page = Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap()).join(PAGE);
    let mut files = vec![];
    list(&page, &mut files);
    files.sort();
    if files.is_empty() {
        println!("cargo::error=There is no page in {PAGE}: run \"npm run build:program\".");
        return;
    }
    let mut table = String::from("&[\n");
    for file in files {
        let name = file.strip_prefix(&page).unwrap().to_str().unwrap();
        table += &format!(
            "({:?}, include_bytes!({:?})),\n",
            name.replace('\\', "/"),
            file
        );
    }
    table += "]";
    let out = Path::new(&std::env::var("OUT_DIR").unwrap()).join("page.rs");
    std::fs::write(out, table).unwrap();

    let icon = "web/public/favicon.ico";
    println!("cargo::rerun-if-changed={icon}");
    winresource::WindowsResource::new()
        .set_icon(icon)
        .set("FileDescription", "DSP Seed Finder")
        .set("ProductName", "DSP Seed Finder")
        .compile()
        .unwrap();
}
