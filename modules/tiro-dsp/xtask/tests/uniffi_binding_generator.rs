use std::path::{Path, PathBuf};

use tiro_dsp_xtask::command_runner::CommandRunner;
use tiro_dsp_xtask::module_file_system::ModuleFileSystem;
use tiro_dsp_xtask::module_layout::ModuleLayout;
use tiro_dsp_xtask::uniffi_binding_generator::UniffiBindingGenerator;

#[test]
fn creates_the_swift_binding_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let generator = UniffiBindingGenerator::new(layout, CommandRunner, ModuleFileSystem);

    let command =
        generator.create_language_command("swift", &[], Path::new("/tiro/modules/tiro-dsp/ios/Generated"));

    assert_eq!(
        command.get_program(),
        Path::new("/tiro/modules/tiro-dsp/rust/target/release/uniffi-bindgen")
    );
    assert_eq!(command.get_current_dir(), Some(Path::new("/tiro/modules/tiro-dsp/rust")));
    let arguments: Vec<String> = command
        .get_args()
        .map(|argument| argument.to_string_lossy().into_owned())
        .collect();
    assert_eq!(
        arguments,
        vec![
            "generate".to_string(),
            "--library".to_string(),
            "/tiro/modules/tiro-dsp/rust/target/release/libtiro_dsp.dylib".to_string(),
            "--language".to_string(),
            "swift".to_string(),
            "--out-dir".to_string(),
            "/tiro/modules/tiro-dsp/ios/Generated".to_string(),
        ]
    );
}

#[test]
fn forwards_extra_arguments_to_the_kotlin_binding_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let generator = UniffiBindingGenerator::new(layout, CommandRunner, ModuleFileSystem);

    let command = generator.create_language_command(
        "kotlin",
        &["--no-format"],
        Path::new("/tiro/modules/tiro-dsp/android/src/main/java"),
    );

    let arguments: Vec<String> = command
        .get_args()
        .map(|argument| argument.to_string_lossy().into_owned())
        .collect();
    assert_eq!(
        arguments,
        vec![
            "generate".to_string(),
            "--library".to_string(),
            "/tiro/modules/tiro-dsp/rust/target/release/libtiro_dsp.dylib".to_string(),
            "--language".to_string(),
            "kotlin".to_string(),
            "--no-format".to_string(),
            "--out-dir".to_string(),
            "/tiro/modules/tiro-dsp/android/src/main/java".to_string(),
        ]
    );
}
