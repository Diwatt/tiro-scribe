// swift-tools-version:5.9
import PackageDescription

let package = Package(
  name: "OnDeviceSpeech",
  platforms: [
    .iOS("26.0"),
    .macOS("26.0")
  ],
  targets: [
    .target(
      name: "OnDeviceSpeech",
      path: ".",
      exclude: [
        "Tests",
        "OnDeviceSpeechModule.swift"
      ]
    ),
    .testTarget(
      name: "OnDeviceSpeechTests",
      dependencies: ["OnDeviceSpeech"],
      path: "Tests"
    )
  ]
)
