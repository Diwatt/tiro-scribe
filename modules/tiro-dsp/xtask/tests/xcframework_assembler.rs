mod test_fixture;

use std::path::{Path, PathBuf};

use test_fixture::TestDirectory;
use tiro_dsp_xtask::command_runner::CommandRunner;
use tiro_dsp_xtask::module_file_system::ModuleFileSystem;
use tiro_dsp_xtask::module_layout::ModuleLayout;
use tiro_dsp_xtask::xcframework_assembler::XcframeworkAssembler;

#[test]
fn creates_the_xcodebuild_xcframework_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let assembler = XcframeworkAssembler::new(layout, CommandRunner, ModuleFileSystem);

    let command = assembler.create_xcodebuild_command(
        Path::new("/tiro/headers"),
        Path::new("/tiro/modules/tiro-dsp/ios/TiroDsp.xcframework"),
    );

    assert_eq!(command.get_program(), "xcodebuild");
    assert_eq!(command.get_current_dir(), Some(Path::new("/tiro/modules/tiro-dsp")));
    let arguments: Vec<String> = command
        .get_args()
        .map(|argument| argument.to_string_lossy().into_owned())
        .collect();
    assert_eq!(
        arguments,
        vec![
            "-create-xcframework".to_string(),
            "-library".to_string(),
            "/tiro/modules/tiro-dsp/rust/target/aarch64-apple-ios/release/libtiro_dsp.a".to_string(),
            "-headers".to_string(),
            "/tiro/headers".to_string(),
            "-library".to_string(),
            "/tiro/modules/tiro-dsp/rust/target/aarch64-apple-ios-sim/release/libtiro_dsp.a"
                .to_string(),
            "-headers".to_string(),
            "/tiro/headers".to_string(),
            "-output".to_string(),
            "/tiro/modules/tiro-dsp/ios/TiroDsp.xcframework".to_string(),
        ]
    );
}

#[test]
fn reports_missing_generated_headers_without_packaging() {
    let directory = TestDirectory::create("xcframework-missing-headers");
    let layout = ModuleLayout::from_module_dir(directory.get_path().to_path_buf());
    let assembler = XcframeworkAssembler::new(layout, CommandRunner, ModuleFileSystem);

    let error = assembler.assemble().err().expect("missing headers are rejected");

    assert!(error.starts_with("cannot copy UniFFI header: "));
}
