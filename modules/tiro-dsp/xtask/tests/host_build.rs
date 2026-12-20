use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use tiro_dsp_xtask::command_runner::CommandRunner;
use tiro_dsp_xtask::host_build::HostBuild;
use tiro_dsp_xtask::module_layout::ModuleLayout;

#[test]
fn creates_the_host_library_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let host_build = HostBuild::new(layout, CommandRunner);

    let command = host_build.create_library_command();

    assert_eq!(command.get_program(), "cargo");
    assert_eq!(command.get_current_dir(), Some(Path::new("/tiro/modules/tiro-dsp/rust")));
    assert_eq!(
        command.get_args().collect::<Vec<_>>(),
        HostBuild::LIBRARY_ARGUMENTS.iter().map(OsStr::new).collect::<Vec<_>>()
    );
}

#[test]
fn creates_the_bindgen_binary_command() {
    let layout = ModuleLayout::from_module_dir(PathBuf::from("/tiro/modules/tiro-dsp"));
    let host_build = HostBuild::new(layout, CommandRunner);

    let command = host_build.create_bindgen_command();

    assert_eq!(command.get_program(), "cargo");
    assert_eq!(
        command.get_args().collect::<Vec<_>>(),
        HostBuild::BINDGEN_ARGUMENTS.iter().map(OsStr::new).collect::<Vec<_>>()
    );
}
