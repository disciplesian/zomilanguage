import SwiftUI

/// Christmas decoration colors: berry red, star gold, pine green and warm white.
private enum Festive {
    static let bulbs: [Color] = [
        Color(hex: 0xE23B48),
        Color(hex: 0xF2B94B),
        Color(hex: 0x3FA56B),
        Color(hex: 0xFFF1CF),
        Color(hex: 0x5B8FD9),
    ]
    static let pine = Color(hex: 0x1F6B43)
    static let pineDark = Color(hex: 0x154F31)
    static let pineLight = Color(hex: 0x2E8556)
    static let gold = Color(hex: 0xF2B94B)
    static let trunk = Color(hex: 0x6B4226)

    /// Repeatable 0...1 value for an index, so decorations never jump between frames.
    static func seed(_ i: Int, _ salt: Double) -> Double {
        let v = sin(Double(i) * 12.9898 + salt * 78.233) * 43758.5453
        return v - floor(v)
    }
}

// MARK: - String of lights

/// A string of Christmas lights that sags between hooks and twinkles softly.
/// With Reduce Motion on, the bulbs stay lit and still.
struct ChristmasLightsGarland: View {
    var height: CGFloat = 26
    /// Draw for a dark backdrop whatever the app theme (the Appearance preview card).
    var onDarkBackdrop: Bool = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(ThemeManager.self) private var theme

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 15.0, paused: reduceMotion)) { timeline in
            let time = reduceMotion ? 0 : timeline.date.timeIntervalSinceReferenceDate
            Canvas { context, size in
                draw(in: &context, size: size, time: time)
            }
        }
        .frame(height: height)
        .frame(maxWidth: .infinity)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, time: Double) {
        let span: CGFloat = 84
        let count = max(Int((size.width / span).rounded()), 2)
        let step = size.width / CGFloat(count)
        let top: CGFloat = 3
        let sag: CGFloat = height * 0.42
        let wire = (theme.isDark || onDarkBackdrop) ? Color(hex: 0x0B1A12) : Color(hex: 0x33473B)

        var path = Path()
        path.move(to: CGPoint(x: 0, y: top))
        for i in 0..<count {
            let x0 = CGFloat(i) * step
            let x1 = x0 + step
            path.addQuadCurve(to: CGPoint(x: x1, y: top), control: CGPoint(x: (x0 + x1) / 2, y: top + sag * 2))
        }
        context.stroke(path, with: .color(wire), lineWidth: 1.4)

        var bulbIndex = 0
        for i in 0..<count {
            let x0 = CGFloat(i) * step
            let x1 = x0 + step
            let control = CGPoint(x: (x0 + x1) / 2, y: top + sag * 2)
            for t in [0.2, 0.5, 0.8] {
                let u = CGFloat(t)
                let px = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * control.x + u * u * x1
                let py = (1 - u) * (1 - u) * top + 2 * (1 - u) * u * control.y + u * u * top
                let color = Festive.bulbs[bulbIndex % Festive.bulbs.count]
                let phase = Festive.seed(bulbIndex, 1) * .pi * 2
                let speed = 1.6 + Festive.seed(bulbIndex, 2) * 1.6
                let brightness = reduceMotion ? 1 : 0.55 + 0.45 * (0.5 + 0.5 * sin(time * speed + phase))

                // Soft halo, cap and bulb.
                let halo = CGRect(x: px - 8, y: py - 1, width: 16, height: 16)
                context.fill(Path(ellipseIn: halo), with: .color(color.opacity(0.22 * brightness)))
                context.fill(Path(CGRect(x: px - 1.6, y: py - 0.5, width: 3.2, height: 3)), with: .color(wire))
                let bulb = CGRect(x: px - 3.2, y: py + 2, width: 6.4, height: 9)
                context.fill(Path(ellipseIn: bulb), with: .color(color.opacity(0.45 + 0.55 * brightness)))
                let shine = CGRect(x: px - 1.6, y: py + 3.5, width: 1.8, height: 3)
                context.fill(Path(ellipseIn: shine), with: .color(.white.opacity(0.55 * brightness)))
                bulbIndex += 1
            }
        }
    }
}

// MARK: - Tree

/// A small decorated Christmas tree with a gently shining star and twinkling ornaments.
struct ChristmasTreeView: View {
    var size: CGFloat = 44
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 15.0, paused: reduceMotion)) { timeline in
            let time = reduceMotion ? 0 : timeline.date.timeIntervalSinceReferenceDate
            Canvas { context, canvasSize in
                draw(in: &context, size: canvasSize, time: time)
            }
        }
        .frame(width: size, height: size * 1.2)
        .accessibilityLabel(L("Christmas tree"))
        .accessibilityAddTraits(.isImage)
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, time: Double) {
        let w = size.width
        let h = size.height

        // Trunk.
        context.fill(
            Path(roundedRect: CGRect(x: w * 0.43, y: h * 0.84, width: w * 0.14, height: h * 0.14), cornerRadius: 1.5),
            with: .color(Festive.trunk)
        )

        // Three tiers, widest at the bottom.
        let tiers: [(top: CGFloat, bottom: CGFloat, half: CGFloat, color: Color)] = [
            (0.42, 0.88, 0.48, Festive.pineDark),
            (0.27, 0.68, 0.38, Festive.pine),
            (0.14, 0.48, 0.27, Festive.pineLight),
        ]
        for tier in tiers {
            var p = Path()
            p.move(to: CGPoint(x: w * 0.5, y: h * tier.top))
            p.addLine(to: CGPoint(x: w * (0.5 + tier.half), y: h * tier.bottom))
            p.addQuadCurve(
                to: CGPoint(x: w * (0.5 - tier.half), y: h * tier.bottom),
                control: CGPoint(x: w * 0.5, y: h * (tier.bottom + 0.05))
            )
            p.closeSubpath()
            context.fill(p, with: .color(tier.color))
        }

        // Gold tinsel swag.
        var tinsel = Path()
        tinsel.move(to: CGPoint(x: w * 0.26, y: h * 0.56))
        tinsel.addQuadCurve(to: CGPoint(x: w * 0.76, y: h * 0.62), control: CGPoint(x: w * 0.5, y: h * 0.70))
        tinsel.move(to: CGPoint(x: w * 0.18, y: h * 0.78))
        tinsel.addQuadCurve(to: CGPoint(x: w * 0.84, y: h * 0.80), control: CGPoint(x: w * 0.5, y: h * 0.90))
        context.stroke(tinsel, with: .color(Festive.gold.opacity(0.85)), lineWidth: 1.2)

        // Ornaments.
        let ornaments: [CGPoint] = [
            CGPoint(x: 0.42, y: 0.36), CGPoint(x: 0.60, y: 0.42),
            CGPoint(x: 0.34, y: 0.58), CGPoint(x: 0.58, y: 0.64), CGPoint(x: 0.72, y: 0.56),
            CGPoint(x: 0.28, y: 0.80), CGPoint(x: 0.48, y: 0.84), CGPoint(x: 0.68, y: 0.80),
        ]
        for (i, point) in ornaments.enumerated() {
            let color = Festive.bulbs[i % Festive.bulbs.count]
            let twinkle = reduceMotion ? 1 : 0.6 + 0.4 * (0.5 + 0.5 * sin(time * (1.8 + Double(i) * 0.23) + Double(i)))
            let r = w * 0.055
            let rect = CGRect(x: w * point.x - r, y: h * point.y - r, width: r * 2, height: r * 2)
            context.fill(Path(ellipseIn: rect.insetBy(dx: -r * 0.8, dy: -r * 0.8)), with: .color(color.opacity(0.18 * twinkle)))
            context.fill(Path(ellipseIn: rect), with: .color(color.opacity(0.55 + 0.45 * twinkle)))
        }

        // Star.
        let pulse = reduceMotion ? 1 : 0.92 + 0.08 * sin(time * 2.4)
        let center = CGPoint(x: w * 0.5, y: h * 0.12)
        let outer = w * 0.12 * pulse
        context.fill(
            Path(ellipseIn: CGRect(x: center.x - outer * 1.9, y: center.y - outer * 1.9, width: outer * 3.8, height: outer * 3.8)),
            with: .color(Festive.gold.opacity(0.22))
        )
        context.fill(starPath(center: center, outer: outer, inner: outer * 0.45), with: .color(Festive.gold))
    }

    private func starPath(center: CGPoint, outer: CGFloat, inner: CGFloat) -> Path {
        var path = Path()
        for i in 0..<10 {
            let angle = -Double.pi / 2 + Double(i) * Double.pi / 5
            let radius = i.isMultiple(of: 2) ? outer : inner
            let point = CGPoint(x: center.x + CGFloat(cos(angle)) * radius, y: center.y + CGFloat(sin(angle)) * radius)
            if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        path.closeSubpath()
        return path
    }
}

// MARK: - Snow

/// Light, sparse snowfall drawn over the app. Never blocks taps.
/// Hidden when Reduce Motion is on.
struct SnowfallView: View {
    var flakeCount: Int = 26
    /// Draw for a dark backdrop whatever the app theme (the Appearance preview card).
    var onDarkBackdrop: Bool = false
    /// Stay inside the parent's frame instead of covering the whole screen.
    var contained: Bool = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(ThemeManager.self) private var theme

    var body: some View {
        if !reduceMotion {
            TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
                let time = timeline.date.timeIntervalSinceReferenceDate
                Canvas { context, size in
                    let flakeColor = (theme.isDark || onDarkBackdrop)
                        ? Color.white.opacity(0.75)
                        : Color(hex: 0x9FB0C8).opacity(0.75)
                    for i in 0..<flakeCount {
                        let speed = 16 + Festive.seed(i, 3) * 26
                        let radius = 1.2 + Festive.seed(i, 4) * 2.2
                        let travel = Double(size.height) + 24
                        let y = (Festive.seed(i, 5) * travel + time * speed).truncatingRemainder(dividingBy: travel) - 12
                        let drift = sin(time * (0.4 + Festive.seed(i, 6) * 0.6) + Double(i)) * (6 + Festive.seed(i, 7) * 12)
                        let x = Festive.seed(i, 8) * Double(size.width) + drift
                        let rect = CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2)
                        context.fill(Path(ellipseIn: rect), with: .color(flakeColor))
                    }
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .ignoresSafeArea(edges: contained ? [] : .all)
        }
    }
}

// MARK: - Modifiers

extension View {
    /// Hangs a string of Christmas lights at the top of a screen when decorations are on.
    func holidayGarland() -> some View {
        modifier(HolidayGarlandModifier())
    }
}

private struct HolidayGarlandModifier: ViewModifier {
    @Environment(ThemeManager.self) private var theme

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .top, spacing: 0) {
            if theme.decorations.showsLights {
                ChristmasLightsGarland()
                    .transition(.opacity)
            }
        }
    }
}
