use std::env;

use tiro_dsp_xtask::dsp_build::DspBuild;

#[test]
fn resolves_the_build_environment_from_the_ndk_variables() {
    env::set_var("ANDROID_NDK_HOME", "");
    env::set_var("ANDROID_HOME", "");
    env::set_var("HOME", "");
    assert!(DspBuild::from_environment().is_err());

    env::set_var("ANDROID_NDK_HOME", "/tiro/xtask-test-ndk");
    assert!(DspBuild::from_environment().is_ok());
}
