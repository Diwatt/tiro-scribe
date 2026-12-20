use std::cmp::Ordering;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

/// Resolves the Android NDK home handed to cargo-ndk, newest installed first.
pub struct AndroidNdkHome {
    directory: PathBuf,
}

impl AndroidNdkHome {
    const MISSING_MESSAGE: &str =
        "Android NDK not found: set ANDROID_NDK_HOME or install an NDK under ANDROID_HOME/ndk";

    pub fn from_environment() -> Result<Self, String> {
        let ndk_home = env::var("ANDROID_NDK_HOME").ok();
        let android_home = env::var("ANDROID_HOME").ok();
        let home = env::var("HOME").ok();

        Self::from_variables(ndk_home.as_deref(), android_home.as_deref(), home.as_deref())
    }

    pub fn from_variables(
        ndk_home: Option<&str>,
        android_home: Option<&str>,
        home: Option<&str>,
    ) -> Result<Self, String> {
        if let Some(directory) = ndk_home.filter(|value| !value.is_empty()) {
            return Ok(Self::new(PathBuf::from(directory)));
        }
        let sdk_root = Self::get_sdk_root(android_home, home)?;
        let directory = Self::find_latest_ndk_in(&sdk_root.join("ndk"))?;

        Ok(Self::new(directory))
    }

    pub fn new(directory: PathBuf) -> Self {
        Self { directory }
    }

    pub fn compare_ndk_versions(left: &Path, right: &Path) -> Ordering {
        let left_parts = Self::get_version_parts_of(left);
        let right_parts = Self::get_version_parts_of(right);

        left_parts.cmp(&right_parts)
    }

    pub fn get_directory(&self) -> &Path {
        &self.directory
    }

    fn find_latest_ndk_in(ndk_root: &Path) -> Result<PathBuf, String> {
        let entries = fs::read_dir(ndk_root).map_err(|_| Self::MISSING_MESSAGE.to_string())?;
        let mut candidates: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.is_dir())
            .collect();
        candidates.sort_by(|left, right| Self::compare_ndk_versions(left, right));

        candidates
            .pop()
            .ok_or_else(|| Self::MISSING_MESSAGE.to_string())
    }

    fn get_sdk_root(android_home: Option<&str>, home: Option<&str>) -> Result<PathBuf, String> {
        if let Some(root) = android_home.filter(|value| !value.is_empty()) {
            return Ok(PathBuf::from(root));
        }
        let home = home.ok_or_else(|| Self::MISSING_MESSAGE.to_string())?;

        Ok(PathBuf::from(home).join("Library/Android/sdk"))
    }

    fn get_version_parts_of(path: &Path) -> Vec<u64> {
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .split('.')
            .filter_map(|part| part.parse().ok())
            .collect()
    }
}
