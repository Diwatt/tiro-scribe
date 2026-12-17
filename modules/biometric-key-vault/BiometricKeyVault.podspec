Pod::Spec.new do |s|
  s.name           = 'BiometricKeyVault'
  s.version        = '1.0.0'
  s.summary        = 'Expo module for the vault biometric slot: hardware-gated wrap/unwrap under the OS biometric prompt'
  s.description    = 'A secure biometric key vault module for Expo/React Native: the wrapping key never leaves the hardware keystore'
  s.author         = 'Tiro Scribe'
  s.homepage       = 'https://github.com/Diwatt/tiro-scribe'
  s.platforms      = { :ios => '26.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'SUPPORTED_PLATFORMS' => 'iphoneos iphonesimulator',
    'SUPPORTS_MACCATALYST' => 'NO',
    'SUPPORTS_MAC_DESIGNED_FOR_IPHONE_IPAD' => 'NO'
  }

  s.source_files = "ios/**/*.{h,m,mm,swift}"
  s.exclude_files = "ios/Tests/**/*", "ios/Package.swift"

  s.preserve_paths = "ios/**/*.swift"
end
