Pod::Spec.new do |s|
  s.name           = 'TiroDsp'
  s.version        = '1.0.0'
  s.summary        = 'Expo module exposing the shared Rust DSP core (prosody measures and mel spectrograms)'
  s.description   = 'Wraps the pure-Rust tiro-dsp core through UniFFI-generated Swift bindings: smoothed cepstral peak prominence, LTAS alpha ratio and the Kaldi/NeMo mel spectrogram pipelines'
  s.author         = 'Tiro Scribe'
  s.homepage       = 'https://github.com/Diwatt/tiro-scribe'
  s.platforms      = { :ios => '26.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.vendored_frameworks = 'ios/TiroDsp.xcframework'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    # The simulator slice ships arm64 only: exclude x86_64 like the app target.
    'EXCLUDED_ARCHS[sdk=iphonesimulator*]' => 'x86_64',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'SUPPORTED_PLATFORMS' => 'iphoneos iphonesimulator',
    'SUPPORTS_MACCATALYST' => 'NO',
    'SUPPORTS_MAC_DESIGNED_FOR_IPHONE_IPAD' => 'NO'
  }

  s.source_files = "ios/**/*.{swift}"
  s.preserve_paths = "ios/**/*.swift", "ios/TiroDsp.xcframework/**/*"
end
