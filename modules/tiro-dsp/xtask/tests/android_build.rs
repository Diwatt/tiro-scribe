use std::path::{Path, PathBuf};

use tiro_dsp_xtask::android_build::AndroidBuild;
use tiro_dsp_xtask::android_ndk_home::AndroidNdkHome;
use tiro_dsp_xtask::command_runner::CommandRunner;
use tiro_dsp_xtask::module_layout::ModuleLayout;

#[test]
fn creates_the_cargo_ndk_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let ndk_home = AndroidNdkHome::new(PathBuf::from("/tiro/ndk"));
    let android_build = AndroidBuild::new(layout, CommandRunner, ndk_home);

    let command = android_build.create_build_command();

    assert_eq!(command.get_program(), "cargo");
    assert_eq!(command.get_current_dir(), Some(Path::new("/tiro/modules/tiro-dsp/rust")));
    let arguments: Vec<String> = command
        .get_args()
        .map(|argument| argument.to_string_lossy().into_owned())
        .collect();
    assert_eq!(
        arguments,
        vec![
            "ndk".to_string(),
            "-t".to_string(),
            "arm64-v8a".to_string(),
            "-o".to_string(),
            "/tiro/modules/tiro-dsp/android/src/main/jniLibs".to_string(),
            "build".to_string(),
            "--release".to_string(),
            "--lib".to_string(),
        ]
    );
}

#[test]
fn hands_the_ndk_home_to_cargo_ndk() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let ndk_home = AndroidNdkHome::new(PathBuf::from("/tiro/ndk"));
    let android_build = AndroidBuild::new(layout, CommandRunner, ndk_home);

    let command = android_build.create_build_command();

    let (key, value) = command
        .get_envs()
        .find(|(name, _)| *name == "ANDROID_NDK_HOME")
        .expect("ANDROID_NDK_HOME is set");
    assert_eq!(key, "ANDROID_NDK_HOME");
    assert_eq!(Path::new(value.expect("non-empty value")), Path::new("/tiro/ndk"));
}
