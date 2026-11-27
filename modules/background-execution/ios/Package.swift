// swift-tools-version:6.2
import PackageDescription

let package = Package(
  name: "BackgroundExecution",
  platforms: [
    .iOS(.v26)
  ],
  targets: [
    .target(
      name: "BackgroundExecution",
      path: ".",
      exclude: [
        "Tests",
        // Requires an Xcode target linking ExpoModulesCore (Expo Exception base
        // class); only the module wrapper rejects with it.
        "BackgroundExecutionModule.swift",
        "Error/ExecutionRequestException.swift"
      ]
    ),
    .testTarget(
      name: "BackgroundExecutionTests",
      dependencies: ["BackgroundExecution"],
      path: "Tests"
    )
  ]
)
