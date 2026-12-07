import SwiftUI

/// Christmas decoration colors: berry red, star gold, pine green and warm white.
private enum Festive {
    static let bulbs: [Color] = [
        Color(hex: 0xC8323F),
        Color(hex: 0xD9A441),
        Color(hex: 0x2E8556),
        Color(hex: 0xFFE7B8),
        Color(hex: 0x5E86C9),
    ]
    static let pineDeep = Color(hex: 0x14492F)
    static let pine = Color(hex: 0x1F6B47)
    static let pineLight = Color(hex: 0x2F8A5C)
    static let gold = Color(hex: 0xD9A441)
    static let goldLight = Color(hex: 0xF3CD7A)
    static let trunk = Color(hex: 0x6B4226)

    /// Repeatable 0...1 value for an index, so decorations never jump between frames.
    static func seed(_ i: Int, _ salt: Double) -> Double {
        let v = sin(Double(i) * 12.9898 + salt * 78.233) * 43758.5453
        return v - floor(v)
    }

    /// Smooth 0...1 breathing curve (eased sine) for twinkles.
    static func breathe(_ time: Double, speed: Double, phase: Double) -> Double {
        let s = 0.5 + 0.5 * sin(time * speed + phase)
        return s * s * (3 - 2 * s)
    }

    /// Seconds for one on-off blink of a bulb.
    static let blinkPeriod = 1.65

    /// Colourful chase: bulbs blink in three groups, one after another, with a
    /// short smooth fade. Each bulb takes the next colour while it is dark, so
    /// colours travel along the string. Returns the glow and the colour.
    static func blink(_ time: Double, bulb index: Int) -> (glow: Double, color: Color) {
        let group = Double(index % 3)
        let beat = time / blinkPeriod - group / 3
        let wave = 0.5 + 0.5 * sin(beat * .pi * 2)
        let s = min(max((wave - 0.3) * 2.6, 0), 1)
        let glow = 0.1 + 0.9 * s * s * (3 - 2 * s)
        // The colour changes at the darkest point of the blink.
        let cycle = Int(floor(beat + 0.25))
        let n = bulbs.count
        let colorIndex = ((index + cycle) % n + n) % n
        return (glow, bulbs[colorIndex])
    }
}

// MARK: - String of lights

/// A fine string of Christmas lights that sags between hooks and blinks in
/// colour, with a soft bloom around each bulb (brighter at night).
/// With Reduce Motion on, the bulbs stay lit and still.
struct ChristmasLightsGarland: View {
    var height: CGFloat = 24
    /// Draw for a dark backdrop whatever the app theme (the Appearance preview card).
    var onDarkBackdrop: Bool = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(ThemeManager.self) private var theme

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: reduceMotion)) { timeline in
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
        let dark = theme.isDark || onDarkBackdrop
        let moonlit = theme.isMoonlit && !onDarkBackdrop
        let span: CGFloat = 96
        let count = max(Int((size.width / span).rounded()), 2)
        let step = size.width / CGFloat(count)
        let top: CGFloat = 2
        let sag: CGFloat = height * 0.36
        let wire = dark ? Color(hex: 0x0A1A11).opacity(0.9) : Color(hex: 0x2F4A3B).opacity(0.55)

        var path = Path()
        path.move(to: CGPoint(x: 0, y: top))
        for i in 0..<count {
            let x0 = CGFloat(i) * step
            let x1 = x0 + step
            path.addQuadCurve(to: CGPoint(x: x1, y: top), control: CGPoint(x: (x0 + x1) / 2, y: top + sag * 2))
        }
        context.stroke(path, with: .color(wire), style: StrokeStyle(lineWidth: 1, lineCap: .round))

        var bulbIndex = 0
        for i in 0..<count {
            let x0 = CGFloat(i) * step
            let x1 = x0 + step
            let control = CGPoint(x: (x0 + x1) / 2, y: top + sag * 2)
            for t in [0.18, 0.39, 0.61, 0.82] {
                let u = CGFloat(t)
                let px = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * control.x + u * u * x1
                let py = (1 - u) * (1 - u) * top + 2 * (1 - u) * u * control.y + u * u * top
                let color: Color
                let glow: Double
                if reduceMotion {
                    color = Festive.bulbs[bulbIndex % Festive.bulbs.count]
                    glow = 1
                } else {
                    (glow, color) = Festive.blink(time, bulb: bulbIndex)
                }

                // Soft bloom: a radial fade, stronger on dark themes and under the moon.
                let bloomRadius: CGFloat = moonlit ? 13 : 9
                let bloomStrength = moonlit ? 0.7 : (dark ? 0.42 : 0.26)
                let center = CGPoint(x: px, y: py + 6)
                let bloomRect = CGRect(x: center.x - bloomRadius, y: center.y - bloomRadius, width: bloomRadius * 2, height: bloomRadius * 2)
                context.fill(
                    Path(ellipseIn: bloomRect),
                    with: .radialGradient(
                        Gradient(colors: [color.opacity(bloomStrength * glow), color.opacity(0)]),
                        center: center, startRadius: 0, endRadius: bloomRadius
                    )
                )
                // Cap.
                context.fill(
                    Path(roundedRect: CGRect(x: px - 1.4, y: py - 0.5, width: 2.8, height: 2.6), cornerRadius: 0.6),
                    with: .color(wire)
                )
                // Bulb with a vertical shade.
                let bulb = CGRect(x: px - 2.6, y: py + 1.8, width: 5.2, height: 7.6)
                context.fill(
                    Path(ellipseIn: bulb),
                    with: .linearGradient(
                        Gradient(colors: [color.opacity(0.35 + 0.65 * glow), color.opacity(0.2 + 0.6 * glow)]),
                        startPoint: CGPoint(x: px, y: bulb.minY), endPoint: CGPoint(x: px, y: bulb.maxY)
                    )
                )
                let shine = CGRect(x: px - 1.3, y: py + 3, width: 1.4, height: 2.4)
                context.fill(Path(ellipseIn: shine), with: .color(.white.opacity(0.6 * glow)))
                bulbIndex += 1
            }
        }
    }
}

// MARK: - Tree

/// A small decorated Christmas tree: layered branches with soft shading, a
/// spiral of tiny lights, ornaments and a gently shining star.
/// Tapping it turns the room lights off (moonlit Christmas night) and on again.
struct ChristmasTreeView: View {
    var size: CGFloat = 44
    /// The Appearance preview tree is only a picture.
    var interactive: Bool = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(ThemeManager.self) private var theme

    var body: some View {
        if interactive {
            Button {
                if theme.lightsOff { Haptics.light() } else { Haptics.medium() }
                withAnimation(.easeInOut(duration: 0.6)) { theme.lightsOff.toggle() }
            } label: {
                tree
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(.rect)
            }
            .buttonStyle(PressableButtonStyle())
            .accessibilityLabel(L("Christmas tree"))
            .accessibilityHint(theme.lightsOff ? L("Turn the lights on") : L("Turn the lights off"))
        } else {
            tree
                .accessibilityLabel(L("Christmas tree"))
                .accessibilityAddTraits(.isImage)
        }
    }

    private var tree: some View {
        let moonlit = interactive && theme.isMoonlit
        return TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: reduceMotion)) { timeline in
            let time = reduceMotion ? 0 : timeline.date.timeIntervalSinceReferenceDate
            Canvas { context, canvasSize in
                draw(in: &context, size: canvasSize, time: time, moonlit: moonlit)
            }
        }
        .frame(width: size, height: size * 1.2)
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, time: Double, moonlit: Bool) {
        let w = size.width
        let h = size.height

        // Ground shadow and trunk.
        context.fill(
            Path(ellipseIn: CGRect(x: w * 0.18, y: h * 0.93, width: w * 0.64, height: h * 0.05)),
            with: .color(.black.opacity(0.10))
        )
        context.fill(
            Path(roundedRect: CGRect(x: w * 0.44, y: h * 0.82, width: w * 0.12, height: h * 0.13), cornerRadius: 1.5),
            with: .color(Festive.trunk)
        )

        // Four tiers, widest at the bottom, each shaded left to right.
        let tiers: [(top: CGFloat, bottom: CGFloat, half: CGFloat)] = [
            (0.44, 0.86, 0.47),
            (0.32, 0.70, 0.39),
            (0.21, 0.54, 0.31),
            (0.12, 0.38, 0.22),
        ]
        for (index, tier) in tiers.enumerated() {
            var p = Path()
            let left = CGPoint(x: w * (0.5 - tier.half), y: h * tier.bottom)
            let right = CGPoint(x: w * (0.5 + tier.half), y: h * tier.bottom)
            p.move(to: CGPoint(x: w * 0.5, y: h * tier.top))
            p.addQuadCurve(to: right, control: CGPoint(x: w * (0.5 + tier.half * 0.55), y: h * (tier.top + (tier.bottom - tier.top) * 0.55)))
            // Scalloped bottom edge.
            let scallops = 4
            for s in 0..<scallops {
                let x0 = right.x - (right.x - left.x) * CGFloat(s) / CGFloat(scallops)
                let x1 = right.x - (right.x - left.x) * CGFloat(s + 1) / CGFloat(scallops)
                p.addQuadCurve(to: CGPoint(x: x1, y: left.y), control: CGPoint(x: (x0 + x1) / 2, y: left.y + h * 0.035))
            }
            p.addQuadCurve(to: CGPoint(x: w * 0.5, y: h * tier.top), control: CGPoint(x: w * (0.5 - tier.half * 0.55), y: h * (tier.top + (tier.bottom - tier.top) * 0.55)))
            p.closeSubpath()
            let lift = Double(index) * 0.06
            context.fill(
                p,
                with: .linearGradient(
                    Gradient(colors: [Festive.pineLight.opacity(0.94 + lift), Festive.pine, Festive.pineDeep]),
                    startPoint: CGPoint(x: left.x, y: h * tier.top), endPoint: CGPoint(x: right.x, y: left.y)
                )
            )
        }

        // Spiral of tiny colourful lights, blinking like the string.
        let lights = 14
        let halo: CGFloat = moonlit ? 3.4 : 2.4
        for i in 0..<lights {
            let f = Double(i) / Double(lights - 1)
            let y = h * (0.22 + 0.60 * f)
            let spread = 0.10 + 0.34 * f
            let x = w * (0.5 + spread * sin(f * .pi * 5.2))
            let color: Color
            let glow: Double
            if reduceMotion {
                color = i.isMultiple(of: 2) ? Festive.goldLight : Festive.bulbs[(i / 2) % Festive.bulbs.count]
                glow = 1
            } else {
                (glow, color) = Festive.blink(time + Festive.seed(i, 9) * 0.2, bulb: i)
            }
            let r = w * 0.022
            context.fill(
                Path(ellipseIn: CGRect(x: x - r * halo, y: y - r * halo, width: r * halo * 2, height: r * halo * 2)),
                with: .radialGradient(Gradient(colors: [color.opacity((moonlit ? 0.75 : 0.45) * glow), color.opacity(0)]),
                                      center: CGPoint(x: x, y: y), startRadius: 0, endRadius: r * halo)
            )
            context.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)),
                         with: .color(color.opacity(0.4 + 0.6 * glow)))
        }

        // Ornaments with a small highlight.
        let ornaments: [CGPoint] = [
            CGPoint(x: 0.44, y: 0.33), CGPoint(x: 0.60, y: 0.46),
            CGPoint(x: 0.36, y: 0.56), CGPoint(x: 0.68, y: 0.64),
            CGPoint(x: 0.27, y: 0.79), CGPoint(x: 0.50, y: 0.75), CGPoint(x: 0.75, y: 0.82),
        ]
        let ornamentColors = [Festive.bulbs[0], Festive.bulbs[1], Festive.bulbs[4], Festive.bulbs[0], Festive.bulbs[1], Festive.bulbs[0], Festive.bulbs[4]]
        for (i, point) in ornaments.enumerated() {
            let r = w * 0.05
            let c = CGPoint(x: w * point.x, y: h * point.y)
            let rect = CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)
            context.fill(Path(ellipseIn: rect), with: .color(ornamentColors[i]))
            context.fill(Path(ellipseIn: CGRect(x: c.x - r * 0.55, y: c.y - r * 0.6, width: r * 0.6, height: r * 0.5)),
                         with: .color(.white.opacity(0.55)))
        }

        // Star with a slow shimmer.
        let pulse = reduceMotion ? 1 : 0.94 + 0.06 * Festive.breathe(time, speed: 1.1, phase: 0)
        let center = CGPoint(x: w * 0.5, y: h * 0.10)
        let outer = w * 0.115 * pulse
        let starHalo: CGFloat = moonlit ? 3.0 : 2.2
        context.fill(
            Path(ellipseIn: CGRect(x: center.x - outer * starHalo, y: center.y - outer * starHalo, width: outer * starHalo * 2, height: outer * starHalo * 2)),
            with: .radialGradient(Gradient(colors: [Festive.goldLight.opacity(moonlit ? 0.7 : 0.40), Festive.goldLight.opacity(0)]),
                                  center: center, startRadius: 0, endRadius: outer * starHalo)
        )
        context.fill(
            starPath(center: center, outer: outer, inner: outer * 0.46),
            with: .linearGradient(Gradient(colors: [Festive.goldLight, Festive.gold]),
                                  startPoint: CGPoint(x: center.x, y: center.y - outer), endPoint: CGPoint(x: center.x, y: center.y + outer))
        )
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

/// Gentle snowfall with depth: many small, soft flakes far away, a few
/// larger ones close by. Never blocks taps. Hidden when Reduce Motion is on.
struct SnowfallView: View {
    var flakeCount: Int = 30
    /// Draw for a dark backdrop whatever the app theme (the Appearance preview card).
    var onDarkBackdrop: Bool = false
    /// Stay inside the parent's frame instead of covering the whole screen.
    var contained: Bool = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(ThemeManager.self) private var theme

    /// Far, middle and near layers: share of flakes, size, speed, blur, opacity.
    private struct Layer {
        let share: Double
        let radius: ClosedRange<Double>
        let speed: ClosedRange<Double>
        let blur: Double
        let opacity: Double
    }

    private let layers: [Layer] = [
        Layer(share: 0.55, radius: 0.8...1.5, speed: 9...15, blur: 0.6, opacity: 0.55),
        Layer(share: 0.33, radius: 1.6...2.4, speed: 16...24, blur: 0, opacity: 0.8),
        Layer(share: 0.12, radius: 2.8...4.0, speed: 26...36, blur: 1.6, opacity: 0.7),
    ]

    var body: some View {
        if !reduceMotion {
            TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
                let time = timeline.date.timeIntervalSinceReferenceDate
                Canvas { context, size in
                    let dark = theme.isDark || onDarkBackdrop
                    let flakeColor = dark ? Color.white : Color(hex: 0xA9B8CC)
                    var start = 0
                    for (layerIndex, layer) in layers.enumerated() {
                        let count = max(Int((Double(flakeCount) * layer.share).rounded()), 1)
                        context.drawLayer { layerContext in
                            if layer.blur > 0 { layerContext.addFilter(.blur(radius: layer.blur)) }
                            for n in 0..<count {
                                let i = start + n
                                let radius = layer.radius.lowerBound + Festive.seed(i, 4) * (layer.radius.upperBound - layer.radius.lowerBound)
                                let speed = layer.speed.lowerBound + Festive.seed(i, 3) * (layer.speed.upperBound - layer.speed.lowerBound)
                                let travel = Double(size.height) + 24
                                let y = (Festive.seed(i, 5) * travel + time * speed).truncatingRemainder(dividingBy: travel) - 12
                                let sway = sin(time * (0.25 + Festive.seed(i, 6) * 0.35) + Double(i)) * (5 + Festive.seed(i, 7) * 10 + Double(layerIndex) * 3)
                                let x = Festive.seed(i, 8) * Double(size.width) + sway
                                let rect = CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2)
                                let alpha = layer.opacity * (dark ? 0.85 : 0.75) * (0.7 + 0.3 * Festive.seed(i, 10))
                                layerContext.fill(Path(ellipseIn: rect), with: .color(flakeColor.opacity(alpha)))
                            }
                        }
                        start += count
                    }
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .ignoresSafeArea(edges: contained ? [] : .all)
        }
    }
}

// MARK: - Moon

/// A full moon that rises over the app when the room lights are off, with a
/// soft halo and a faint wash of moonlight. Never blocks taps.
struct MoonlightView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var risen = false

    private let moonSize: CGFloat = 54

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .topLeading) {
                // Moonlight falling across the top of the screen.
                RadialGradient(
                    colors: [Color(hex: 0xDDE6FF).opacity(0.16), Color(hex: 0xDDE6FF).opacity(0)],
                    center: UnitPoint(x: 0.62, y: 0.02),
                    startRadius: 0,
                    endRadius: max(proxy.size.width, proxy.size.height) * 0.6
                )
                .ignoresSafeArea()

                TimelineView(.animation(minimumInterval: 1.0 / 20.0, paused: reduceMotion)) { timeline in
                    let time = reduceMotion ? 0 : timeline.date.timeIntervalSinceReferenceDate
                    Canvas { context, size in
                        drawMoon(in: &context, size: size, time: time)
                    }
                }
                .frame(width: moonSize * 3, height: moonSize * 3)
                .position(x: proxy.size.width * 0.62, y: moonSize * 0.95)
                .offset(y: risen ? 0 : 28)
                .opacity(risen ? 1 : 0)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onAppear {
            withAnimation(reduceMotion ? .none : .easeOut(duration: 1.4)) { risen = true }
        }
    }

    private func drawMoon(in context: inout GraphicsContext, size: CGSize, time: Double) {
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        let r = moonSize / 2
        let shimmer = reduceMotion ? 1 : 0.9 + 0.1 * Festive.breathe(time, speed: 0.5, phase: 0)
        let halo = r * 3 * shimmer
        context.fill(
            Path(ellipseIn: CGRect(x: center.x - halo, y: center.y - halo, width: halo * 2, height: halo * 2)),
            with: .radialGradient(
                Gradient(colors: [Color(hex: 0xFFF6DA).opacity(0.42), Color(hex: 0xE9EEFF).opacity(0.12), Color(hex: 0xE9EEFF).opacity(0)]),
                center: center, startRadius: r * 0.8, endRadius: halo
            )
        )
        let disc = CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2)
        context.fill(
            Path(ellipseIn: disc),
            with: .radialGradient(
                Gradient(colors: [Color(hex: 0xFFFCEF), Color(hex: 0xF4EBCB), Color(hex: 0xE2D6AE)]),
                center: CGPoint(x: center.x - r * 0.3, y: center.y - r * 0.3), startRadius: 0, endRadius: r * 1.5
            )
        )
        // Soft grey seas and craters.
        let craters: [(x: CGFloat, y: CGFloat, s: CGFloat)] = [
            (-0.32, -0.18, 0.30), (0.22, -0.34, 0.18), (0.30, 0.18, 0.26),
            (-0.12, 0.36, 0.16), (-0.42, 0.22, 0.12), (0.05, 0.02, 0.10),
        ]
        for c in craters {
            let cr = r * c.s
            let cc = CGPoint(x: center.x + r * c.x, y: center.y + r * c.y)
            context.fill(
                Path(ellipseIn: CGRect(x: cc.x - cr, y: cc.y - cr, width: cr * 2, height: cr * 2)),
                with: .color(Color(hex: 0xB9AE8E).opacity(0.32))
            )
        }
    }
}

// MARK: - Greeting card

/// Seasonal card on Translate: a greeting and English phrases that fill the
/// box and translate into Zomi in one tap. The greeting stays in English until
/// a fluent reviewer approves the Zomi wording.
struct ChristmasGreetingCard: View {
    var onPick: (String) -> Void
    var onClose: () -> Void

    @Environment(ThemeManager.self) private var theme

    static let phrases = [
        "Merry Christmas",
        "Happy New Year",
        "Peace on earth",
        "God bless you",
        "Joy to the world",
    ]

    var body: some View {
        let colors = theme.colors
        let pine = colors.isDark ? Color(hex: 0x7FC79B) : Color(hex: 0x1F6B47)
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(L("Merry Christmas"))
                        .scaledFont(size: 22, weight: .semibold)
                        .foregroundStyle(colors.text)
                        .accessibilityAddTraits(.isHeader)
                    Text(L("Tap a greeting to translate it into Zomi."))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                ChristmasTreeView(size: 46)
                Button {
                    Haptics.light()
                    onClose()
                } label: {
                    Image(systemName: "xmark")
                        .scaledFont(size: 12, weight: .semibold)
                        .foregroundStyle(colors.textMuted)
                        .frame(width: 44, height: 44, alignment: .topTrailing)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L("Hide greeting card"))
            }

            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(Self.phrases, id: \.self) { phrase in
                        Button {
                            Haptics.light()
                            onPick(phrase)
                        } label: {
                            Text(verbatim: phrase)
                                .scaledFont(size: 13, weight: .semibold)
                                .foregroundStyle(pine)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 36)
                                .background(pine.opacity(colors.isDark ? 0.16 : 0.08), in: Capsule())
                                .overlay(Capsule().strokeBorder(pine.opacity(0.28), lineWidth: 1))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .accessibilityHint(L("Translates this greeting into Zomi"))
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
        .padding(.leading, 18)
        .padding(.trailing, 6)
        .padding(.vertical, 14)
        .background(colors.card, in: .rect(cornerRadius: 18))
        .overlay(alignment: .leading) {
            UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: 18)
                .fill(pine)
                .frame(width: 4)
        }
        .clipShape(.rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(colors.glassBorder, lineWidth: 1))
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
