Pod::Spec.new do |s|
  s.name           = 'DeviceStatus'
  s.version        = '1.0.0'
  s.summary        = 'Expo module reading the device thermal status and memory signals with change events'
  s.description    = 'Reads the device thermal status (iOS ProcessInfo.thermalState, Android PowerManager) and memory signals (iOS os_proc_available_memory, Android ActivityManager) and emits thermal change events; headroom on Android only'
  s.author         = 'Tiro Scribe'
  s.homepage       = 'https://github.com/Diwatt/tiro-scribe'
  s.platforms      = { :ios => '16.4' }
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
