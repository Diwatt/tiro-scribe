use std::env;
use std::fs;
use std::path::{Path, PathBuf};

/// Filesystem operations with the tiro-dsp error mapping, shared by the build actors.
#[derive(Clone, Copy)]
pub struct ModuleFileSystem;

impl ModuleFileSystem {
    pub fn copy_file(&self, source: &Path, destination: &Path, label: &str) -> Result<(), String> {
        fs::copy(source, destination).map_err(|error| format!("cannot copy {label}: {error}"))?;

        Ok(())
    }

    pub fn create_directory(&self, directory: &Path) -> Result<(), String> {
        fs::create_dir_all(directory)
            .map_err(|error| format!("cannot create {}: {error}", directory.display()))
    }

    pub fn create_process_temp_directory(&self, prefix: &str) -> Result<PathBuf, String> {
        let directory = env::temp_dir().join(format!("{prefix}-{}", std::process::id()));
        self.create_directory(&directory)?;

        Ok(directory)
    }

    pub fn read_file(&self, path: &Path) -> Result<Vec<u8>, String> {
        fs::read(path).map_err(|error| format!("cannot read {}: {error}", path.display()))
    }

    pub fn remove_directory_if_exists(&self, directory: &Path) -> Result<(), String> {
        if directory.exists() {
            fs::remove_dir_all(directory)
                .map_err(|error| format!("cannot remove {}: {error}", directory.display()))?;
        }

        Ok(())
    }

    pub fn remove_directory_quietly(&self, directory: &Path) {
        let _ = fs::remove_dir_all(directory);
    }

    pub fn write_file(&self, path: &Path, contents: &str) -> Result<(), String> {
        fs::write(path, contents)
            .map_err(|error| format!("cannot write {}: {error}", path.display()))
    }
}
