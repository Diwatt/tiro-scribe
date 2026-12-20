use sha2::{Digest, Sha256};

use crate::module_file_system::ModuleFileSystem;
use crate::module_layout::ModuleLayout;

/// Writes rust-artifacts.sha256 for the generated native and binding artifacts.
pub struct ArtifactChecksumWriter {
    layout: ModuleLayout,
    files: ModuleFileSystem,
}

impl ArtifactChecksumWriter {
    pub const ARTIFACT_RELATIVE_PATHS: [&str; 7] = [
        "ios/TiroDsp.xcframework/ios-arm64/libtiro_dsp.a",
        "ios/TiroDsp.xcframework/ios-arm64-simulator/libtiro_dsp.a",
        "android/src/main/jniLibs/arm64-v8a/libtiro_dsp.so",
        "ios/Generated/tiro_dsp.swift",
        "ios/Generated/tiro_dspFFI.h",
        "ios/Generated/tiro_dspFFI.modulemap",
        "android/src/main/java/uniffi/tiro_dsp/tiro_dsp.kt",
    ];

    pub fn new(layout: ModuleLayout, files: ModuleFileSystem) -> Self {
        Self { layout, files }
    }

    pub fn write(&self) -> Result<(), String> {
        println!("[tiro-dsp] writing rust-artifacts.sha256");
        let mut lines = String::new();
        for relative in Self::ARTIFACT_RELATIVE_PATHS {
            let path = self.layout.get_artifact_path(relative);
            let bytes = self.files.read_file(&path)?;
            let digest = Sha256::digest(&bytes);
            lines.push_str(&format!("{}  {}\n", hex::encode(digest), relative));
        }
        let checksum_file = self.layout.get_checksum_file();
        self.files.write_file(&checksum_file, &lines)
    }
}
