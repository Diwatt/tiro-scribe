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
        "BackgroundExecutionModule.swift"
      ]
    ),
    .testTarget(
      name: "BackgroundExecutionTests",
      dependencies: ["BackgroundExecution"],
      path: "Tests"
    )
  ]
)
