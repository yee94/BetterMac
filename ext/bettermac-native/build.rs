fn main() {
    #[cfg(target_os = "macos")]
    {
        let preview = "src/macos/preview";
        println!("cargo:rerun-if-changed={preview}");
        let mut build = cc::Build::new();
        build
            .files(
                [
                    "BMWindow.m",
                    "BMPreviewPanel.m",
                    "BMPreview.m",
                    "BMThumbnails.m",
                    "BMDock.m",
                ]
                .map(|file| format!("{preview}/{file}")),
            )
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("bettermac_preview");
        // Rust's final link skips Clang's default libraries. @available checks
        // for Liquid Glass need the platform version helper from compiler-rt.
        let runtime = build
            .get_compiler()
            .to_command()
            .arg("-print-file-name=libclang_rt.osx.a")
            .output()
            .expect("query the macOS Clang runtime");
        let path = String::from_utf8(runtime.stdout).expect("Clang runtime path");
        let archive = std::path::Path::new(path.trim());
        assert!(
            runtime.status.success() && archive.is_file(),
            "missing macOS Clang runtime at {archive:?}"
        );
        println!(
            "cargo:rustc-link-search=native={}",
            archive.parent().unwrap().display()
        );
        println!("cargo:rustc-link-lib=static:-bundle=clang_rt.osx");
        println!("cargo:rustc-link-lib=framework=ScreenCaptureKit");
        println!("cargo:rustc-link-lib=framework=CoreMedia");
        println!("cargo:rustc-link-lib=framework=VideoToolbox");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rustc-link-lib=framework=ApplicationServices");
        println!("cargo:rustc-link-lib=framework=CoreFoundation");
        println!("cargo:rustc-link-lib=framework=IOKit");
        println!("cargo:rustc-link-lib=framework=AppKit");
    }
}
