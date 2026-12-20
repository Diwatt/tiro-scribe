use crate::android_build::AndroidBuild;
use crate::android_ndk_home::AndroidNdkHome;
use crate::artifact_checksum_writer::ArtifactChecksumWriter;
use crate::command_runner::CommandRunner;
use crate::host_build::HostBuild;
use crate::ios_build::IosBuild;
use crate::module_file_system::ModuleFileSystem;
use crate::module_layout::ModuleLayout;
use crate::uniffi_binding_generator::UniffiBindingGenerator;
use crate::xcframework_assembler::XcframeworkAssembler;

/// Builds the tiro-dsp native artifacts for iOS and Android, sequentially.
pub struct DspBuild {
    host_build: HostBuild,
    ios_build: IosBuild,
    android_build: AndroidBuild,
    uniffi_binding_generator: UniffiBindingGenerator,
    xcframework_assembler: XcframeworkAssembler,
    artifact_checksum_writer: ArtifactChecksumWriter,
}

impl DspBuild {
    pub fn from_environment() -> Result<Self, String> {
        let layout = ModuleLayout::from_environment()?;
        let ndk_home = AndroidNdkHome::from_environment()?;
        let commands = CommandRunner;
        let files = ModuleFileSystem;

        Ok(Self {
            host_build: HostBuild::new(layout.clone(), commands),
            ios_build: IosBuild::new(layout.clone(), commands),
            android_build: AndroidBuild::new(layout.clone(), commands, ndk_home),
            uniffi_binding_generator: UniffiBindingGenerator::new(layout.clone(), commands, files),
            xcframework_assembler: XcframeworkAssembler::new(layout.clone(), commands, files),
            artifact_checksum_writer: ArtifactChecksumWriter::new(layout, files),
        })
    }

    pub fn run(&self) -> Result<(), String> {
        self.host_build.build()?;
        self.ios_build.build()?;
        self.android_build.build()?;
        self.uniffi_binding_generator.generate()?;
        self.xcframework_assembler.assemble()?;
        self.artifact_checksum_writer.write()?;
        println!("[tiro-dsp] done");

        Ok(())
    }
}
