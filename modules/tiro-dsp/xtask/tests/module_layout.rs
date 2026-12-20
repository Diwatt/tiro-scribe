use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use tiro_dsp_xtask::module_layout::ModuleLayout;

#[test]
fn derives_every_path_from_the_module_directory() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));

    assert_eq!(layout.get_module_dir(), Path::new("/tiro/modules/tiro-dsp"));
    assert_eq!(layout.get_rust_dir(), Path::new("/tiro/modules/tiro-dsp/rust"));
    assert_eq!(
        layout.get_android_java_dir(),
        PathBuf::from("/tiro/modules/tiro-dsp/android/src/main/java")
    );
    assert_eq!(
        layout.get_android_jni_libs_dir(),
        PathBuf::from("/tiro/modules/tiro-dsp/android/src/main/jniLibs")
    );
    assert_eq!(
        layout.get_artifact_path("ios/sample.a"),
        PathBuf::from("/tiro/modules/tiro-dsp/ios/sample.a")
    );
    assert_eq!(
        layout.get_bindgen_binary(),
        PathBuf::from("/tiro/modules/tiro-dsp/rust/target/release/uniffi-bindgen")
    );
    assert_eq!(
        layout.get_checksum_file(),
        PathBuf::from("/tiro/modules/tiro-dsp/rust-artifacts.sha256")
    );
    assert_eq!(
        layout.get_host_library(),
        PathBuf::from("/tiro/modules/tiro-dsp/rust/target/release/libtiro_dsp.dylib")
    );
    assert_eq!(
        layout.get_ios_generated_dir(),
        PathBuf::from("/tiro/modules/tiro-dsp/ios/Generated")
    );
    assert_eq!(
        layout.get_target_library_of("aarch64-apple-ios"),
        PathBuf::from("/tiro/modules/tiro-dsp/rust/target/aarch64-apple-ios/release/libtiro_dsp.a")
    );
    assert_eq!(
        layout.get_xcframework_dir(),
        PathBuf::from("/tiro/modules/tiro-dsp/ios/TiroDsp.xcframework")
    );
}

#[test]
fn locates_the_module_from_the_xtask_manifest() {
    let layout = ModuleLayout::from_environment().expect("layout");

    assert_eq!(layout.get_module_dir().file_name(), Some(OsStr::new("tiro-dsp")));
    assert_eq!(layout.get_rust_dir(), layout.get_module_dir().join("rust"));
}
