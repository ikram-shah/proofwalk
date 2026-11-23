// swift-tools-version:5.9
import PackageDescription

// Pure Foundation logic shared by the iOS app. Builds and tests on Linux and macOS.
let package = Package(
    name: "ElementCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "ElementCore", targets: ["ElementCore"])],
    targets: [
        .target(name: "ElementCore"),
        .testTarget(name: "ElementCoreTests", dependencies: ["ElementCore"]),
    ]
)
