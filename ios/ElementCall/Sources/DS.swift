import SwiftUI
import UIKit

// ProofWalk design system, iOS side. Same tokens as web/app/src/styles.css, light and dark:
// navy for the app, hi-vis yellow only for "still needed", concrete greys, steel dashed outline for anything the cloud wrote,
// four condition colours that always sit beside their word (Good, Fair, Poor, Severe). System type sizes (Dynamic Type).
enum DS {
    private static func c(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
    static let navy = c(0x1b365d, 0x4c7cc4)
    static let navyBg = c(0xe7ecf3, 0x172a44)
    static let link = c(0x1b365d, 0x94b8ea)
    static let steel = c(0x47657f, 0x9db4ca)
    static let steelLine = c(0x7f98b0, 0x6f8aa5)
    static let concrete = c(0xf2f2ef, 0x182636)
    static let hv = Color(UIColor(hex: 0xffcc00))
    static let hvInk = Color(UIColor(hex: 0x1b365d))
    static let needLine = c(0xb08a00, 0xffcc00)
    static let good = c(0x337657, 0x5fb98a)
    static let fair = c(0x8a6312, 0xd6a53a)
    static let poor = c(0xa8492a, 0xe8835e)
    static let sev = c(0xa72b2b, 0xf07373)
    static let goodBg = c(0xe3efe8, 0x17301f)
    static let sevBg = c(0xf7e6e4, 0x3a1c1c)
    static let soon = c(0x7a5710, 0xe3b65c)
    static let soonBg = c(0xf4ead8, 0x33290f)
    static let t1 = c(0x1b2430, 0xe8ecf1)
    static let t2 = c(0x4f5866, 0xaeb9c8)
    static let t3 = c(0x636b77, 0x8f9cb0)
    static let sep = c(0xe3e4e0, 0x24344a)
    static let track = c(0xe3e4e0, 0x2a3b54)
    static let bg = c(0xf7f7f4, 0x0d1825)
    static let card = c(0xffffff, 0x13202f)
    /// Older views (the on-device eval sheet) tint with this.
    static let ink = navy

    /// Spacing on the 4pt grid (docs/design/GUIDELINES.md); same values as the web --sp-* tokens.
    enum Space {
        static let xs: CGFloat = 4, s: CGFloat = 8, m: CGFloat = 12, l: CGFloat = 16, xl: CGFloat = 24, xxl: CGFloat = 32, xxxl: CGFloat = 48
    }
    /// Radii; same values as the web --r-* tokens. Phone surfaces (this app) use `phone` for cards and big buttons.
    enum Radius {
        static let control: CGFloat = 6, card: CGFloat = 8, phone: CGFloat = 12
    }
    /// Minimum tap target and the one button height.
    static let tap: CGFloat = 44

    static func cs(_ level: Int?) -> Color {
        switch level { case 1: return good; case 2: return fair; case 3: return poor; case 4: return sev; default: return track }
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255, blue: CGFloat(hex & 0xff) / 255, alpha: 1)
    }
}

/// Condition as four segments filled to the level. The word always sits beside it, so colour never carries the meaning alone.
struct CondBar: View {
    let cs: Int?
    var width: CGFloat? = 64
    var height: CGFloat = 6
    var body: some View {
        HStack(spacing: height > 6 ? 5 : 3) {
            ForEach(1...4, id: \.self) { i in
                Capsule().fill(i <= (cs ?? 0) ? DS.cs(cs) : DS.track).frame(height: height)
            }
        }
        .frame(width: width)
        .animation(.easeOut(duration: 0.15), value: cs)
        .accessibilityHidden(true)
    }
}

/// Bar plus word: "▮▮▯▯ Fair".
struct CondLabel: View {
    let cs: Int?
    let word: String
    var large = false
    var body: some View {
        HStack(spacing: DS.Space.s) {
            CondBar(cs: cs, width: large ? 88 : 64)
            Text(word).font(large ? .title2.weight(.semibold) : .subheadline.weight(.semibold)).foregroundStyle(DS.cs(cs))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(word)
    }
}

/// Parts rated out of the bridge's total. Full turns green with a check. Empty shows only the track.
struct Ring: View {
    let done: Int
    let total: Int
    var size: CGFloat = 28
    var body: some View {
        let complete = total > 0 && done >= total
        ZStack {
            Circle().stroke(DS.track, lineWidth: size > 36 ? 4 : 3)
            if done > 0 {
                Circle().trim(from: 0, to: total > 0 ? CGFloat(min(done, total)) / CGFloat(total) : 0)
                    .stroke(complete ? DS.good : DS.link, style: StrokeStyle(lineWidth: size > 36 ? 4 : 3, lineCap: .round))
                    .rotationEffect(.degrees(-90))
            }
            if complete { Image(systemName: "checkmark").font(.system(size: size * 0.38, weight: .bold)).foregroundStyle(DS.good) }
            else if size > 36 { Text("\(done)/\(total)").font(.system(size: size * 0.26, weight: .bold)).monospacedDigit().foregroundStyle(DS.t2) }
        }
        .frame(width: size, height: size)
        .animation(.smooth, value: done)
        .accessibilityElement()
        .accessibilityLabel("\(done) of \(total) parts rated")
    }
}

/// Anything the cloud wrote sits in a steel dashed outline, so it reads apart from what the inspector said.
struct CloudCard<Content: View>: View {
    let title: String
    var systemImage = "cloud"
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: DS.Space.s) {
            Label(title, systemImage: systemImage).font(.footnote.weight(.semibold)).foregroundStyle(DS.steel)
            content
        }
        .padding(DS.Space.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: DS.Radius.phone).strokeBorder(DS.steelLine, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
    }
}

/// A plain grouped card (white on concrete in light, dark grey in dark).
struct Panel<Content: View>: View {
    var tint: Color? = nil
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: DS.Space.s) { content }
            .padding(DS.Space.m)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tint ?? DS.card, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
            .overlay(RoundedRectangle(cornerRadius: DS.Radius.phone).strokeBorder(DS.sep, lineWidth: tint == nil ? 1 : 0))
    }
}

/// The one hi-vis mark: the detail the rating still needs.
struct StillNeeded: View {
    var body: some View {
        Text("Still needed").font(.caption.weight(.semibold))
            .padding(.horizontal, DS.Space.s).padding(.vertical, 2)
            .foregroundStyle(DS.hvInk).background(DS.hv, in: RoundedRectangle(cornerRadius: DS.Radius.control))
    }
}

/// Small status tag on a repair: Now, Soon, Plan.
struct WhenTag: View {
    let when: String
    var body: some View {
        let (text, fg, bg): (String, Color, Color) = when == "NOW" ? ("First", DS.sev, DS.sevBg) : when == "SOON" ? ("Next", DS.soon, DS.soonBg) : ("Later", DS.t2, DS.concrete)
        Text(text).font(.caption.weight(.semibold)).padding(.horizontal, DS.Space.s).padding(.vertical, 2)
            .foregroundStyle(fg).background(bg, in: Capsule())
    }
}

/// Full-width primary button: navy, white text.
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .frame(maxWidth: .infinity, minHeight: DS.tap)
            .foregroundStyle(.white)
            .background(DS.navy.opacity(enabled ? (configuration.isPressed ? 0.85 : 1) : 0.4), in: RoundedRectangle(cornerRadius: DS.Radius.phone))
    }
}

/// Secondary button: concrete fill, navy text.
struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .frame(maxWidth: .infinity, minHeight: DS.tap)
            .foregroundStyle(DS.link)
            .background(DS.concrete.opacity(configuration.isPressed ? 0.7 : 1), in: RoundedRectangle(cornerRadius: DS.Radius.phone))
    }
}

/// An SF Symbol for a bridge part, by its name.
func partSymbol(_ name: String) -> String {
    let n = name.lowercased()
    if n.range(of: "deck|slab|approach", options: .regularExpression) != nil { return "road.lanes" }
    if n.range(of: "girder|beam|stringer", options: .regularExpression) != nil { return "rectangle.split.3x1" }
    if n.contains("bearing") { return "circle.grid.2x1" }
    if n.contains("joint") { return "arrow.left.and.right" }
    if n.contains("rail") { return "rectangle.split.3x3" }
    if n.range(of: "pier|column|cap|abutment", options: .regularExpression) != nil { return "building.columns" }
    if n.range(of: "culvert|pipe", options: .regularExpression) != nil { return "circle.dashed" }
    return "square.grid.2x2"
}

/// Chips that wrap onto the next line when they run out of room.
struct Flow: Layout {
    var spacing: CGFloat = DS.Space.s
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        rows(proposal.width ?? .infinity, subviews).last.map { CGSize(width: proposal.width ?? $0.maxX, height: $0.y + $0.h) } ?? .zero
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, h: CGFloat = 0
        for v in subviews {
            let sz = v.sizeThatFits(.unspecified)
            if x > bounds.minX && x + sz.width > bounds.maxX { x = bounds.minX; y += h + spacing; h = 0 }
            v.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(sz))
            x += sz.width + spacing; h = max(h, sz.height)
        }
    }
    private func rows(_ width: CGFloat, _ subviews: Subviews) -> [(y: CGFloat, h: CGFloat, maxX: CGFloat)] {
        var out: [(y: CGFloat, h: CGFloat, maxX: CGFloat)] = []
        var x: CGFloat = 0, y: CGFloat = 0, h: CGFloat = 0, maxX: CGFloat = 0
        for v in subviews {
            let sz = v.sizeThatFits(.unspecified)
            if x > 0 && x + sz.width > width { y += h + spacing; x = 0; h = 0 }
            x += sz.width + spacing; h = max(h, sz.height); maxX = max(maxX, x - spacing)
        }
        out.append((y, h, maxX))
        return out
    }
}

/// The one disclaimer, word for word as on the web, README and Devpost (web/app/src/ui.tsx DISCLAIMER; docs/PUBLIC_LAUNCH.md).
enum Legal {
    static let disclaimer = "ProofWalk is a demo. Bridge names and places are used for illustration, and every inspection, rating and report is sample data that does not reflect any real structure's condition; it is not for engineering or safety decisions and is not affiliated with or endorsed by any agency."
    /// One line for first launch.
    static let firstLaunch = "Demo with sample data: real place names, invented inspections. Not for engineering or safety decisions."
}
