mod test_fixture;

use std::cmp::Ordering;
use std::path::{Path, PathBuf};

use test_fixture::TestDirectory;
use tiro_dsp_xtask::android_ndk_home::AndroidNdkHome;

const MISSING_MESSAGE: &str =
    "Android NDK not found: set ANDROID_NDK_HOME or install an NDK under ANDROID_HOME/ndk";

#[test]
fn exposes_the_directory_given_to_new() {
    let ndk = AndroidNdkHome::new(PathBuf::from("/tiro/ndk"));

    assert_eq!(ndk.get_directory(), Path::new("/tiro/ndk"));
}

#[test]
fn uses_an_explicit_ndk_home_variable() {
    let ndk = AndroidNdkHome::from_variables(Some("/tiro/ndk"), Some("/tiro/sdk"), None)
        .expect("explicit ndk home");

    assert_eq!(ndk.get_directory(), Path::new("/tiro/ndk"));
}

#[test]
fn ignores_an_empty_ndk_home_variable() {
    let directory = TestDirectory::create("ndk-empty-variable");
    let sdk = directory.create_directory("sdk");
    let expected = directory.create_directory("sdk/ndk/27.0.1");

    let ndk = AndroidNdkHome::from_variables(
        Some(""),
        sdk.to_str(),
        directory.get_path().to_str(),
    )
    .expect("sdk ndk resolved");

    assert_eq!(ndk.get_directory(), expected);
}

#[test]
fn picks_the_newest_ndk_version_as_a_number() {
    let directory = TestDirectory::create("ndk-newest");
    let sdk = directory.create_directory("sdk");
    directory.create_directory("sdk/ndk/27.0.12077973");
    directory.create_directory("sdk/ndk/27.10.11388339");
    directory.create_directory("sdk/ndk/26.9.9");
    directory.write_file("sdk/ndk/not-a-directory", b"");

    let ndk = AndroidNdkHome::from_variables(None, sdk.to_str(), None).expect("newest ndk");

    assert_eq!(ndk.get_directory(), sdk.join("ndk/27.10.11388339"));
}

#[test]
fn falls_back_to_the_default_android_sdk_under_home() {
    let directory = TestDirectory::create("ndk-home-fallback");
    let expected = directory.create_directory("Library/Android/sdk/ndk/28.0.0");

    let ndk = AndroidNdkHome::from_variables(None, None, directory.get_path().to_str())
        .expect("home fallback");

    assert_eq!(ndk.get_directory(), expected);
}

#[test]
fn rejects_a_missing_home_when_android_home_is_absent() {
    let error = AndroidNdkHome::from_variables(None, None, None)
        .err()
        .expect("missing home is rejected");

    assert_eq!(error, MISSING_MESSAGE);
}

#[test]
fn rejects_a_missing_ndk_root() {
    let directory = TestDirectory::create("ndk-missing-root");
    let sdk = directory.create_directory("sdk");

    let error = AndroidNdkHome::from_variables(None, sdk.to_str(), None)
        .err()
        .expect("missing ndk root is rejected");

    assert_eq!(error, MISSING_MESSAGE);
}

#[test]
fn rejects_an_empty_ndk_root() {
    let directory = TestDirectory::create("ndk-empty-root");
    let sdk = directory.create_directory("sdk");
    directory.create_directory("sdk/ndk");

    let error = AndroidNdkHome::from_variables(None, sdk.to_str(), None)
        .err()
        .expect("empty ndk root is rejected");

    assert_eq!(error, MISSING_MESSAGE);
}

#[test]
fn compares_ndk_versions_numerically() {
    assert_eq!(
        AndroidNdkHome::compare_ndk_versions(Path::new("27.0.12077973"), Path::new("27.1.11388339")),
        Ordering::Less,
    );
    assert_eq!(
        AndroidNdkHome::compare_ndk_versions(Path::new("28.0.0"), Path::new("27.9.9")),
        Ordering::Greater,
    );
    assert_eq!(
        AndroidNdkHome::compare_ndk_versions(Path::new("27.0.0"), Path::new("27.0.0")),
        Ordering::Equal,
    );
}
