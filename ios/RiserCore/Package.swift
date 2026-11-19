// swift-tools-version:5.9
import PackageDescription

// Pure Foundation logic shared by the iOS app. Builds and tests on Linux and macOS.
let package = Package(
    name: "RiserCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "RiserCore", targets: ["RiserCore"])],
    targets: [
        .target(name: "RiserCore"),
        .testTarget(name: "RiserCoreTests", dependencies: ["RiserCore"]),
    ]
)
