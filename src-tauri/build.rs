fn main() {
    // Find the Dawn runtime in Debian's private app library directory,
    // Cargo's output directory, or the AppImage's lib directory.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("linux") {
        println!("cargo:rustc-link-arg-bins=-Wl,-rpath,$ORIGIN/../lib/bgaway:$ORIGIN:$ORIGIN/../lib");
    }
    tauri_build::build()
}
