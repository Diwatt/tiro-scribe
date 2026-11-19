// swift-tools-version:5.9
import PackageDescription

let package = Package(
  name: "DeviceStatus",
  platforms: [
    .iOS(.v17)
  ],
  targets: [
    .target(
      name: "DeviceStatus",
      path: ".",
      exclude: [
        "Tests",
        "DeviceStatusModule.swift"
      ]
    ),
    .testTarget(
      name: "DeviceStatusTests",
      dependencies: ["DeviceStatus"],
      path: "Tests"
    )
  ]
)
