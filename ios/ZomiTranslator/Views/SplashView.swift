import SwiftUI

/// Opening animation: the two hornbills glide in toward each other, the
/// hibiscus blooms beneath them, then "ZOMI" zooms in. About 1.2 seconds,
/// once per launch, and a tap skips it. Reduce Motion shows a simple fade.
struct SplashView: View {
    var onFinish: () -> Void

    @Environment(ThemeManager.self) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var birdsIn = false
    @State private var bloom = false
    @State private var wordIn = false
    @State private var fadeIn = false
    @State private var finished = false

    var body: some View {
        let colors = theme.colors
        ZStack {
            colors.background.ignoresSafeArea()

            if festive && theme.decorations.showsTreeAndSnow {
                SnowfallView(flakeCount: 40)
            }

            VStack(spacing: 18) {
                emblem
                VStack(spacing: 4) {
                    Text("ZOMI")
                        .font(.system(size: 46, weight: .black, design: .serif))
                        .tracking(6)
                        .foregroundStyle(colors.text)
                        .scaleEffect(reduceMotion ? 1 : (wordIn ? 1 : 1.9))
                        .opacity(reduceMotion ? 1 : (wordIn ? 1 : 0))
                    Text(L("Translator").uppercased())
                        .scaledFont(size: 13, weight: .semibold)
                        .tracking(4)
                        .foregroundStyle(colors.secondary)
                        .opacity(reduceMotion ? 1 : (wordIn ? 1 : 0))
                }
                if festive && theme.decorations.showsLights {
                    Text(L("Merry Christmas"))
                        .scaledFont(size: 15, weight: .medium)
                        .italic()
                        .foregroundStyle(colors.accent)
                        .opacity(reduceMotion ? 1 : (wordIn ? 1 : 0))
                }
            }
            .opacity(reduceMotion ? (fadeIn ? 1 : 0) : 1)

            if festive && theme.decorations.showsLights {
                VStack {
                    ChristmasLightsGarland(height: 30)
                    Spacer()
                }
            }
        }
        .contentShape(.rect)
        .onTapGesture { finish() }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("Zomi Translator"))
        .accessibilityAddTraits(.isButton)
        .accessibilityHint(L("Tap to skip"))
        .task { await run() }
    }

    private var festive: Bool { theme.showsFestiveSplash }

    private var emblem: some View {
        ZStack {
            Image("HornbillLeft")
                .resizable()
                .scaledToFit()
                .frame(width: 128)
                .offset(x: birdsIn || reduceMotion ? -54 : -220, y: -26)
                .opacity(birdsIn || reduceMotion ? 1 : 0)
            Image("HornbillLeft")
                .resizable()
                .scaledToFit()
                .frame(width: 128)
                .scaleEffect(x: -1, y: 1)
                .offset(x: birdsIn || reduceMotion ? 54 : 220, y: -20)
                .opacity(birdsIn || reduceMotion ? 1 : 0)
            Image("Hibiscus")
                .resizable()
                .scaledToFit()
                .frame(width: 220)
                .offset(y: 58)
                .scaleEffect(bloom || reduceMotion ? 1 : 0.2, anchor: .center)
                .opacity(bloom || reduceMotion ? 1 : 0)
        }
        .frame(width: 260, height: 220)
        .accessibilityHidden(true)
    }

    private func run() async {
        if reduceMotion {
            withAnimation(.easeOut(duration: 0.35)) { fadeIn = true }
            try? await Task.sleep(for: .milliseconds(700))
            finish()
            return
        }
        withAnimation(.spring(response: 0.5, dampingFraction: 0.82)) { birdsIn = true }
        try? await Task.sleep(for: .milliseconds(300))
        withAnimation(.spring(response: 0.42, dampingFraction: 0.62)) { bloom = true }
        try? await Task.sleep(for: .milliseconds(300))
        withAnimation(.spring(response: 0.38, dampingFraction: 0.72)) { wordIn = true }
        try? await Task.sleep(for: .milliseconds(600))
        finish()
    }

    private func finish() {
        guard !finished else { return }
        finished = true
        onFinish()
    }
}
