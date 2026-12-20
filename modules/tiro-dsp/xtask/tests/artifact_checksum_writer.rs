mod test_fixture;

use std::fs;

use sha2::{Digest, Sha256};
use test_fixture::TestDirectory;
use tiro_dsp_xtask::artifact_checksum_writer::ArtifactChecksumWriter;
use tiro_dsp_xtask::module_file_system::ModuleFileSystem;
use tiro_dsp_xtask::module_layout::ModuleLayout;

#[test]
fn writes_one_sha256_line_per_artifact() {
    let directory = TestDirectory::create("checksums-write");
    let mut expected = String::new();
    for relative in ArtifactChecksumWriter::ARTIFACT_RELATIVE_PATHS {
        let contents = format!("content of {relative}");
        directory.write_file(relative, contents.as_bytes());
        let digest = Sha256::digest(contents.as_bytes());
        expected.push_str(&format!("{}  {}\n", hex::encode(digest), relative));
    }
    let layout = ModuleLayout::from_module_dir(directory.get_path().to_path_buf());
    let writer = ArtifactChecksumWriter::new(layout.clone(), ModuleFileSystem);

    writer.write().expect("checksums written");

    let written = fs::read_to_string(layout.get_checksum_file()).expect("checksum file");
    assert_eq!(written, expected);
}

#[test]
fn reports_a_missing_artifact() {
    let directory = TestDirectory::create("checksums-missing");
    let layout = ModuleLayout::from_module_dir(directory.get_path().to_path_buf());
    let writer = ArtifactChecksumWriter::new(layout, ModuleFileSystem);

    let error = writer.write().err().expect("missing artifact is rejected");

    assert!(error.starts_with("cannot read "));
}
