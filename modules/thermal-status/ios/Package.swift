// swift-tools-version:5.9
import PackageDescription

let package = Package(
  name: "ThermalStatus",
  platforms: [
    .iOS(.v17)
  ],
  targets: [
    .target(
      name: "ThermalStatus",
      path: ".",
      exclude: [
        "Tests",
        "ThermalStatusModule.swift"
      ]
    ),
    .testTarget(
      name: "ThermalStatusTests",
      dependencies: ["ThermalStatus"],
      path: "Tests"
    )
  ]
)
