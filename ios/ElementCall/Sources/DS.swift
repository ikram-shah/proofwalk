import SwiftUI

// ProofWalk design system for iOS 26: system type sizes (Dynamic Type), white base, zinc neutrals,
// condition-state colours, violet only for AI. Matches web/app/src/styles.css.
enum DS {
    static let ink = Color(red: 0.035, green: 0.035, blue: 0.043)          // #09090b
    static let fill = Color(red: 0.957, green: 0.957, blue: 0.961)         // #f4f4f5
    static let hairline = Color(red: 0.894, green: 0.894, blue: 0.906)     // #e4e4e7
    static let ai = Color(red: 0.431, green: 0.337, blue: 0.812)           // #6e56cf
    static let aiBg = Color(red: 0.957, green: 0.941, blue: 1.0)           // #f4f0ff
    static let c1 = Color(red: 0.086, green: 0.639, blue: 0.290)           // #16a34a
    static let c2 = Color(red: 0.792, green: 0.541, blue: 0.016)           // #ca8a04
    static let c3 = Color(red: 0.918, green: 0.345, blue: 0.047)           // #ea580c
    static let c4 = Color(red: 0.863, green: 0.149, blue: 0.149)           // #dc2626
    static let need = Color(red: 0.851, green: 0.467, blue: 0.024)         // #d97706
    static let needBg = Color(red: 1.0, green: 0.969, blue: 0.929)         // #fff7ed
    static let needText = Color(red: 0.573, green: 0.251, blue: 0.055)     // #92400e
    static let okBg = Color(red: 0.941, green: 0.992, blue: 0.957)         // #f0fdf4
    static let okText = Color(red: 0.086, green: 0.396, blue: 0.204)       // #166534
    static let badBg = Color(red: 0.996, green: 0.949, blue: 0.949)        // #fef2f2
    static let badText = Color(red: 0.600, green: 0.106, blue: 0.106)      // #991b1b

    static func cs(_ level: Int) -> Color {
        switch level { case 1: return c1; case 2: return c2; case 3: return c3; case 4: return c4; default: return hairline }
    }
}

/// Condition state as four rising bars, filled to the state and coloured by it. Empty bars mean no call yet.
struct CSGlyph: View {
    let cs: Int?
    var large = false
    private static let ratios: [CGFloat] = [0.42, 0.62, 0.81, 1.0]
    var body: some View {
        let h: CGFloat = large ? 18 : 12
        let w: CGFloat = large ? 4.5 : 3
        let level = cs ?? 0
        HStack(alignment: .bottom, spacing: large ? 2 : 1.5) {
            ForEach(0..<4, id: \.self) { i in
                RoundedRectangle(cornerRadius: large ? 1.5 : 1)
                    .fill(i < level ? DS.cs(level) : DS.hairline)
                    .frame(width: w, height: h * CSGlyph.ratios[i])
            }
        }
        .frame(height: h, alignment: .bottom)
        .accessibilityHidden(true)
    }
}

/// Route progress: elements called out of the bridge's total. A full ring turns green with a check.
struct ProgressRing: View {
    let done: Int
    let total: Int
    var body: some View {
        let complete = total > 0 && done >= total
        let part: CGFloat = total > 0 ? CGFloat(min(done, total)) / CGFloat(total) : 0
        ZStack {
            Circle().stroke(DS.hairline, lineWidth: 3)
            Circle().trim(from: 0, to: part)
                .stroke(complete ? DS.c1 : DS.ink, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if complete { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(DS.c1) }
        }
        .frame(width: 26, height: 26)
        .accessibilityElement()
        .accessibilityLabel("\(done) of \(total) elements called")
    }
}

enum TagTone { case ok, warn, bad, plain }

/// Small status label: Agrees, Disagrees, Waiting.
struct TagView: View {
    let text: String
    let tone: TagTone
    var body: some View {
        Text(text)
            .font(.caption.weight(.medium))
            .padding(.horizontal, 8).padding(.vertical, 2)
            .foregroundStyle(fg)
            .background(bg, in: RoundedRectangle(cornerRadius: 6))
    }
    private var fg: Color { switch tone { case .ok: return DS.okText; case .warn: return DS.needText; case .bad: return DS.badText; case .plain: return .secondary } }
    private var bg: Color { switch tone { case .ok: return DS.okBg; case .warn: return DS.needBg; case .bad: return DS.badBg; case .plain: return DS.fill } }
}

/// Evidence chip: green with a check when the note has it, amber ring on the one item the call still depends on.
struct EvidenceChip: View {
    let label: String
    let present: Bool
    let needed: Bool
    var body: some View {
        HStack(spacing: 4) {
            if present { Image(systemName: "checkmark").font(.caption2.weight(.bold)) }
            Text(label)
        }
        .font(.footnote.weight(.medium))
        .padding(.horizontal, 11)
        .frame(height: 30)
        .foregroundStyle(present ? DS.okText : needed ? DS.needText : Color.secondary)
        .background(present ? DS.okBg : needed ? DS.needBg : DS.fill, in: Capsule())
        .overlay { if needed { Capsule().strokeBorder(DS.need, lineWidth: 1.5) } }
        .animation(.easeOut(duration: 0.2), value: present)
        .accessibilityElement(children: .combine)
        .accessibilityValue(present ? "present" : "missing")
    }
}

/// Violet badge for anything a model produced: which model answered and how fast.
struct AIBadge: View {
    let text: String
    var systemImage: String? = nil
    var body: some View {
        HStack(spacing: 4) {
            if let systemImage { Image(systemName: systemImage) }
            Text(text)
        }
        .font(.caption.weight(.medium))
        .padding(.horizontal, 8).padding(.vertical, 3)
        .foregroundStyle(DS.ai)
        .background(DS.aiBg, in: RoundedRectangle(cornerRadius: 6))
    }
}

/// Inline notice: amber for a missing step, red for a critical finding, green for saved.
struct Notice: View {
    let text: String
    let systemImage: String
    let tone: TagTone
    var body: some View {
        Label { Text(text) } icon: { Image(systemName: systemImage) }
            .font(.footnote)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12).padding(.vertical, 10)
            .foregroundStyle(tone == .ok ? DS.okText : tone == .bad ? DS.badText : tone == .warn ? DS.needText : Color.secondary)
            .background(tone == .ok ? DS.okBg : tone == .bad ? DS.badBg : tone == .warn ? DS.needBg : DS.fill, in: RoundedRectangle(cornerRadius: 12))
    }
}

/// Wraps chips onto as many rows as they need.
struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > maxWidth { y += rowHeight + spacing; x = 0; rowHeight = 0 }
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: proposal.width ?? widest, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) {
        var x = bounds.minX, y = bounds.minY, rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX { y += rowHeight + spacing; x = bounds.minX; rowHeight = 0 }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
