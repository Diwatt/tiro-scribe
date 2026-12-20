#![allow(dead_code)]

use std::fs;
use std::path::{Path, PathBuf};

/// Isolated temporary directory cleaned up when the test ends.
pub struct TestDirectory {
    path: PathBuf,
}

impl TestDirectory {
    pub fn create(label: &str) -> Self {
        let path = std::env::temp_dir().join(format!("tiro-dsp-xtask-{}-{label}", std::process::id()));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("test directory");
        Self { path }
    }

    pub fn create_directory(&self, relative: &str) -> PathBuf {
        let directory = self.path.join(relative);
        fs::create_dir_all(&directory).expect("nested directory");
        directory
    }

    pub fn get_path(&self) -> &Path {
        &self.path
    }

    pub fn get_path_of(&self, relative: &str) -> PathBuf {
        self.path.join(relative)
    }

    pub fn write_file(&self, relative: &str, contents: &[u8]) -> PathBuf {
        let file = self.path.join(relative);
        if let Some(parent) = file.parent() {
            fs::create_dir_all(parent).expect("parent directory");
        }
        fs::write(&file, contents).expect("fixture file");
        file
    }
}

impl Drop for TestDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}
