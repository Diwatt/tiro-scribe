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

/// The artifacts a build produces: the whole module or only the iOS side.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum BuildScope {
    All,
    IosOnly,
}

/// Builds the tiro-dsp native artifacts for iOS and Android, sequentially.
pub struct DspBuild {
    host_build: HostBuild,
    ios_build: IosBuild,
    android_build: Option<AndroidBuild>,
    uniffi_binding_generator: UniffiBindingGenerator,
    xcframework_assembler: XcframeworkAssembler,
    artifact_checksum_writer: ArtifactChecksumWriter,
}

impl DspBuild {
    pub fn from_environment() -> Result<Self, String> {
        Self::from_environment_for(BuildScope::All)
    }

    pub fn from_environment_for(scope: BuildScope) -> Result<Self, String> {
        let layout = ModuleLayout::from_environment()?;
        let android_build = match scope {
            BuildScope::All => Some(AndroidBuild::new(
                layout.clone(),
                CommandRunner,
                AndroidNdkHome::from_environment()?,
            )),
            BuildScope::IosOnly => None,
        };
        let commands = CommandRunner;
        let files = ModuleFileSystem;

        Ok(Self {
            host_build: HostBuild::new(layout.clone(), commands),
            ios_build: IosBuild::new(layout.clone(), commands),
            android_build,
            uniffi_binding_generator: UniffiBindingGenerator::new(layout.clone(), commands, files),
            xcframework_assembler: XcframeworkAssembler::new(layout.clone(), commands, files),
            artifact_checksum_writer: ArtifactChecksumWriter::new(layout, files),
        })
    }

    pub fn is_ios_only(&self) -> bool {
        self.android_build.is_none()
    }

    pub fn run(&self) -> Result<(), String> {
        self.host_build.build()?;
        self.ios_build.build()?;
        self.build_android_if_requested()?;
        self.uniffi_binding_generator.generate()?;
        self.xcframework_assembler.assemble()?;
        self.write_checksums_if_complete()?;
        println!("[tiro-dsp] done");

        Ok(())
    }

    fn build_android_if_requested(&self) -> Result<(), String> {
        match &self.android_build {
            Some(android_build) => android_build.build(),
            None => Ok(()),
        }
    }

    fn write_checksums_if_complete(&self) -> Result<(), String> {
        if self.android_build.is_none() {
            return Ok(());
        }
        self.artifact_checksum_writer.write()
    }
}
