Pod::Spec.new do |s|
  s.name           = 'BackgroundExecution'
  s.version        = '1.0.0'
  s.summary        = 'Expo module granting the execution grant on iOS 26+: BGContinuedProcessingTask with title updates, progress and a single release per grant'
  s.description    = 'Requests the continued-processing task at the session end, resolves once the system grants it (launch handler), reports progress and the localized title, and emits one released event with its cause whatever the ending (deadline or user stop)'
  s.author         = 'Tiro Scribe'
  s.homepage       = 'https://github.com/Diwatt/tiro-scribe'
  s.platforms      = { :ios => '26.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'BackgroundTasks'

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
