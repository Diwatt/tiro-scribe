use std::cmp::Ordering;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use sha2::{Digest, Sha256};

/// Builds the tiro-dsp native artifacts for iOS and Android, sequentially.
pub struct DspBuild {
    module_dir: PathBuf,
    rust_dir: PathBuf,
    ndk_home: PathBuf,
}

impl DspBuild {
    const ARTIFACTS: [&str; 7] = [
        "ios/TiroDsp.xcframework/ios-arm64/libtiro_dsp.a",
        "ios/TiroDsp.xcframework/ios-arm64-simulator/libtiro_dsp.a",
        "android/src/main/jniLibs/arm64-v8a/libtiro_dsp.so",
        "ios/Generated/tiro_dsp.swift",
        "ios/Generated/tiro_dspFFI.h",
        "ios/Generated/tiro_dspFFI.modulemap",
        "android/src/main/java/uniffi/tiro_dsp/tiro_dsp.kt",
    ];

    pub fn from_environment() -> Result<Self, String> {
        let module_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .ok_or_else(|| "xtask manifest has no parent module directory".to_string())?
            .to_path_buf();
        let rust_dir = module_dir.join("rust");
        let ndk_home = Self::find_ndk_home()?;

        Ok(Self {
            module_dir,
            rust_dir,
            ndk_home,
        })
    }

    pub fn run(&self) -> Result<(), String> {
        self.build_host_library_and_bindgen()?;
        self.build_ios_targets()?;
        self.build_android_target()?;
        self.generate_bindings()?;
        self.assemble_xcframework()?;
        self.write_artifact_checksums()?;
        println!("[tiro-dsp] done");

        Ok(())
    }

    fn assemble_xcframework(&self) -> Result<(), String> {
        println!("[tiro-dsp] assembling TiroDsp.xcframework");
        let generated_dir = self.module_dir.join("ios/Generated");
        let headers_dir = env::temp_dir().join(format!("tiro-dsp-headers-{}", std::process::id()));
        fs::create_dir_all(&headers_dir)
            .map_err(|error| format!("cannot create {}: {error}", headers_dir.display()))?;
        fs::copy(generated_dir.join("tiro_dspFFI.h"), headers_dir.join("tiro_dspFFI.h"))
            .map_err(|error| format!("cannot copy UniFFI header: {error}"))?;
        fs::copy(
            generated_dir.join("tiro_dspFFI.modulemap"),
            headers_dir.join("module.modulemap"),
        )
        .map_err(|error| format!("cannot copy UniFFI modulemap: {error}"))?;
        let xcframework_dir = self.module_dir.join("ios/TiroDsp.xcframework");
        if xcframework_dir.exists() {
            fs::remove_dir_all(&xcframework_dir)
                .map_err(|error| format!("cannot remove {}: {error}", xcframework_dir.display()))?;
        }
        let mut command = Command::new("xcodebuild");
        command.current_dir(&self.module_dir);
        command.arg("-create-xcframework");
        command
            .arg("-library")
            .arg(self.rust_dir.join("target/aarch64-apple-ios/release/libtiro_dsp.a"));
        command.arg("-headers").arg(&headers_dir);
        command
            .arg("-library")
            .arg(self.rust_dir.join("target/aarch64-apple-ios-sim/release/libtiro_dsp.a"));
        command.arg("-headers").arg(&headers_dir);
        command.arg("-output").arg(&xcframework_dir);
        let result = self.run_command(command);
        let _ = fs::remove_dir_all(&headers_dir);

        result
    }

    fn build_android_target(&self) -> Result<(), String> {
        println!("[tiro-dsp] building aarch64-linux-android (arm64-v8a)");
        let output_dir = self.module_dir.join("android/src/main/jniLibs");
        let mut command = Command::new("cargo");
        command.current_dir(&self.rust_dir);
        command.env("ANDROID_NDK_HOME", &self.ndk_home);
        command.args(["ndk", "-t", "arm64-v8a"]);
        command.arg("-o").arg(&output_dir);
        command.args(["build", "--release", "--lib"]);

        self.run_command(command)
    }

    fn build_host_library_and_bindgen(&self) -> Result<(), String> {
        println!("[tiro-dsp] building host library + uniffi-bindgen");
        let mut library_command = Command::new("cargo");
        library_command.current_dir(&self.rust_dir);
        library_command.args(["build", "--release", "--lib", "--features", "cli"]);
        self.run_command(library_command)?;
        let mut bindgen_command = Command::new("cargo");
        bindgen_command.current_dir(&self.rust_dir);
        bindgen_command.args([
            "build",
            "--release",
            "--features",
            "cli",
            "--bin",
            "uniffi-bindgen",
        ]);

        self.run_command(bindgen_command)
    }

    fn build_ios_targets(&self) -> Result<(), String> {
        for target in ["aarch64-apple-ios", "aarch64-apple-ios-sim"] {
            println!("[tiro-dsp] building {target}");
            let mut command = Command::new("cargo");
            command.current_dir(&self.rust_dir);
            command.args(["build", "--release", "--lib", "--target", target]);
            self.run_command(command)?;
        }

        Ok(())
    }

    fn compare_ndk_versions(left: &Path, right: &Path) -> Ordering {
        let left_name = left.file_name().and_then(|name| name.to_str()).unwrap_or("");
        let right_name = right.file_name().and_then(|name| name.to_str()).unwrap_or("");
        let left_parts: Vec<u64> = left_name.split('.').filter_map(|part| part.parse().ok()).collect();
        let right_parts: Vec<u64> = right_name.split('.').filter_map(|part| part.parse().ok()).collect();

        left_parts.cmp(&right_parts)
    }

    fn find_ndk_home() -> Result<PathBuf, String> {
        if let Ok(ndk_home) = env::var("ANDROID_NDK_HOME") {
            if !ndk_home.is_empty() {
                return Ok(PathBuf::from(ndk_home));
            }
        }
        let sdk_root = match env::var("ANDROID_HOME") {
            Ok(root) if !root.is_empty() => PathBuf::from(root),
            _ => {
                let home = env::var("HOME").map_err(|_| Self::missing_ndk_message())?;
                PathBuf::from(home).join("Library/Android/sdk")
            }
        };
        let ndk_root = sdk_root.join("ndk");
        let entries = fs::read_dir(&ndk_root).map_err(|_| Self::missing_ndk_message())?;
        let mut candidates: Vec<PathBuf> = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                candidates.push(path);
            }
        }
        candidates.sort_by(|left, right| Self::compare_ndk_versions(left, right));

        candidates.pop().ok_or_else(Self::missing_ndk_message)
    }

    fn generate_bindings(&self) -> Result<(), String> {
        println!("[tiro-dsp] generating UniFFI Swift and Kotlin bindings");
        let generated_dir = self.module_dir.join("ios/Generated");
        fs::create_dir_all(&generated_dir)
            .map_err(|error| format!("cannot create {}: {error}", generated_dir.display()))?;
        let bindgen = self.rust_dir.join("target/release/uniffi-bindgen");
        let library = self.rust_dir.join("target/release/libtiro_dsp.dylib");
        let mut swift_command = Command::new(&bindgen);
        swift_command.current_dir(&self.rust_dir);
        swift_command
            .arg("generate")
            .arg("--library")
            .arg(&library)
            .arg("--language")
            .arg("swift")
            .arg("--out-dir")
            .arg(&generated_dir);
        self.run_command(swift_command)?;
        let kotlin_dir = self.module_dir.join("android/src/main/java");
        fs::create_dir_all(&kotlin_dir)
            .map_err(|error| format!("cannot create {}: {error}", kotlin_dir.display()))?;
        let mut kotlin_command = Command::new(&bindgen);
        kotlin_command.current_dir(&self.rust_dir);
        kotlin_command
            .arg("generate")
            .arg("--library")
            .arg(&library)
            .arg("--language")
            .arg("kotlin")
            .arg("--no-format")
            .arg("--out-dir")
            .arg(&kotlin_dir);

        self.run_command(kotlin_command)
    }

    fn missing_ndk_message() -> String {
        "Android NDK not found: set ANDROID_NDK_HOME or install an NDK under ANDROID_HOME/ndk".to_string()
    }

    fn run_command(&self, mut command: Command) -> Result<(), String> {
        println!("[tiro-dsp] running {command:?}");
        let status = command
            .status()
            .map_err(|error| format!("cannot run {command:?}: {error}"))?;
        if !status.success() {
            return Err(format!("command failed with {status}: {command:?}"));
        }

        Ok(())
    }

    fn write_artifact_checksums(&self) -> Result<(), String> {
        println!("[tiro-dsp] writing rust-artifacts.sha256");
        let mut lines = String::new();
        for relative in Self::ARTIFACTS {
            let path = self.module_dir.join(relative);
            let bytes =
                fs::read(&path).map_err(|error| format!("cannot read {}: {error}", path.display()))?;
            let digest = Sha256::digest(&bytes);
            lines.push_str(&format!("{}  {}\n", hex::encode(digest), relative));
        }
        let checksum_path = self.module_dir.join("rust-artifacts.sha256");
        fs::write(&checksum_path, lines)
            .map_err(|error| format!("cannot write {}: {error}", checksum_path.display()))
    }
}
