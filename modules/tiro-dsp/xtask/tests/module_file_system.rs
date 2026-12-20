mod test_fixture;

use std::fs;

use test_fixture::TestDirectory;
use tiro_dsp_xtask::module_file_system::ModuleFileSystem;

#[test]
fn creates_a_process_temp_directory() {
    let files = ModuleFileSystem;

    let directory = files
        .create_process_temp_directory("tiro-dsp-xtask-temp-test")
        .expect("temp directory");

    assert!(directory.is_dir());
    files.remove_directory_quietly(&directory);
    assert!(!directory.exists());
}

#[test]
fn writes_and_reads_a_file() {
    let directory = TestDirectory::create("fs-read-write");
    let files = ModuleFileSystem;
    let file = directory.get_path_of("payload.bin");

    files.write_file(&file, "content").expect("write");
    let bytes = files.read_file(&file).expect("read");

    assert_eq!(bytes, b"content");
}

#[test]
fn copies_a_file_under_a_label() {
    let directory = TestDirectory::create("fs-copy");
    let files = ModuleFileSystem;
    let source = directory.write_file("source.h", b"header");
    let destination = directory.get_path_of("destination.h");

    files
        .copy_file(&source, &destination, "UniFFI header")
        .expect("copy");

    assert_eq!(fs::read(destination).expect("copied file"), b"header");
}

#[test]
fn reports_the_label_when_a_copy_source_is_missing() {
    let directory = TestDirectory::create("fs-copy-missing");
    let files = ModuleFileSystem;
    let missing = directory.get_path_of("missing.h");
    let destination = directory.get_path_of("destination.h");

    let error = files
        .copy_file(&missing, &destination, "UniFFI header")
        .err()
        .expect("missing source is rejected");

    assert!(error.starts_with("cannot copy UniFFI header: "));
}

#[test]
fn reports_a_directory_creation_failure() {
    let directory = TestDirectory::create("fs-create-failure");
    let files = ModuleFileSystem;
    let blocker = directory.write_file("blocker", b"file");

    let error = files
        .create_directory(&blocker)
        .err()
        .expect("directory over a file is rejected");

    assert!(error.starts_with("cannot create "));
}

#[test]
fn reports_a_missing_file_on_read() {
    let directory = TestDirectory::create("fs-read-missing");
    let files = ModuleFileSystem;
    let missing = directory.get_path_of("missing.bin");

    let error = files.read_file(&missing).err().expect("missing file is rejected");

    assert!(error.starts_with("cannot read "));
}

#[test]
fn reports_a_write_failure_without_a_parent_directory() {
    let directory = TestDirectory::create("fs-write-failure");
    let files = ModuleFileSystem;
    let file = directory.get_path_of("missing-parent/file.bin");

    let error = files.write_file(&file, "content").err().expect("write is rejected");

    assert!(error.starts_with("cannot write "));
}

#[test]
fn removes_an_existing_directory() {
    let directory = TestDirectory::create("fs-remove");
    let files = ModuleFileSystem;
    let nested = directory.create_directory("nested/deeper");

    files.remove_directory_if_exists(&nested).expect("remove");

    assert!(!nested.exists());
}

#[test]
fn ignores_a_missing_directory_on_remove() {
    let directory = TestDirectory::create("fs-remove-missing");
    let files = ModuleFileSystem;
    let missing = directory.get_path_of("missing");

    files.remove_directory_if_exists(&missing).expect("missing directory");

    assert!(!missing.exists());
}

#[test]
fn removes_a_directory_quietly() {
    let directory = TestDirectory::create("fs-remove-quietly");
    let files = ModuleFileSystem;
    let nested = directory.create_directory("nested");
    let missing = directory.get_path_of("missing");

    files.remove_directory_quietly(&nested);
    files.remove_directory_quietly(&missing);

    assert!(!nested.exists());
}
