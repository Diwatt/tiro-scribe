// swift-tools-version:5.9
import PackageDescription

let package = Package(
  name: "BiometricKeyVault",
  platforms: [
    .iOS(.v17)
  ],
  targets: [
    .target(
      name: "BiometricKeyVault",
      path: ".",
      exclude: [
        "Tests",
        "BiometricKeyVaultModule.swift"
      ]
    ),
    .testTarget(
      name: "BiometricKeyVaultTests",
      dependencies: ["BiometricKeyVault"],
      path: "Tests"
    )
  ]
)
