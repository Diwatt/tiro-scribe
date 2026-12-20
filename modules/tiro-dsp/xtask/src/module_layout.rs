use std::env;
use std::path::{Path, PathBuf};

/// Resolves the tiro-dsp module layout: every path the build reads or writes.
#[derive(Clone)]
pub struct ModuleLayout {
    module_dir: PathBuf,
    rust_dir: PathBuf,
}

impl ModuleLayout {
    pub fn from_environment() -> Result<Self, String> {
        let module_dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .ok_or_else(|| "xtask manifest has no parent module directory".to_string())?
            .to_path_buf();

        Ok(Self::from_module_dir(module_dir))
    }

    pub fn from_module_dir(module_dir: PathBuf) -> Self {
        let rust_dir = module_dir.join("rust");

        Self {
            module_dir,
            rust_dir,
        }
    }

    pub fn get_android_java_dir(&self) -> PathBuf {
        self.module_dir.join("android/src/main/java")
    }

    pub fn get_android_jni_libs_dir(&self) -> PathBuf {
        self.module_dir.join("android/src/main/jniLibs")
    }

    pub fn get_artifact_path(&self, relative_path: &str) -> PathBuf {
        self.module_dir.join(relative_path)
    }

    pub fn get_bindgen_binary(&self) -> PathBuf {
        self.rust_dir.join("target/release/uniffi-bindgen")
    }

    pub fn get_checksum_file(&self) -> PathBuf {
        self.module_dir.join("rust-artifacts.sha256")
    }

    pub fn get_host_library(&self) -> PathBuf {
        self.rust_dir.join("target/release/libtiro_dsp.dylib")
    }

    pub fn get_ios_generated_dir(&self) -> PathBuf {
        self.module_dir.join("ios/Generated")
    }

    pub fn get_module_dir(&self) -> &Path {
        &self.module_dir
    }

    pub fn get_rust_dir(&self) -> &Path {
        &self.rust_dir
    }

    pub fn get_target_library_of(&self, target: &str) -> PathBuf {
        self.rust_dir
            .join("target")
            .join(target)
            .join("release/libtiro_dsp.a")
    }

    pub fn get_xcframework_dir(&self) -> PathBuf {
        self.module_dir.join("ios/TiroDsp.xcframework")
    }
}
