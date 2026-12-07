import SwiftUI

/// Settings › Appearance: the theme and the Christmas decorations.
struct AppearanceView: View {
    @Environment(ThemeManager.self) private var theme

    var body: some View {
        let colors = theme.colors
        ZStack {
            AppBackground(colors: colors, isDark: colors.isDark)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    ChristmasPreviewCard()

                    sectionTitle(L("Theme"))
                    VStack(spacing: 0) {
                        ForEach(Array(visibleThemes.enumerated()), id: \.element) { index, item in
                            if index > 0 {
                                Rectangle().fill(colors.glassBorder).frame(height: 1).padding(.leading, 78)
                            }
                            themeRow(item)
                        }
                    }
                    .background(colors.card, in: .rect(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(colors.glassBorder, lineWidth: 1))

                    sectionTitle(L("Christmas decorations"))
                    VStack(alignment: .leading, spacing: 14) {
                        HStack(spacing: 14) {
                            ChristmasTreeView(size: 44)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(L("Merry Christmas"))
                                    .scaledFont(size: 15, weight: .semibold)
                                    .foregroundStyle(colors.text)
                                Text(theme.isChristmasSeason
                                     ? L("Shown from December 1 to January 6.")
                                     : L("Comes back on December 1."))
                                    .scaledFont(size: 13)
                                    .foregroundStyle(colors.textSecondary)
                                if theme.decorations.showsTreeAndSnow {
                                    Text(L("Tap the tree to turn the lights off."))
                                        .scaledFont(size: 13)
                                        .foregroundStyle(colors.textMuted)
                                }
                            }
                        }
                        Picker(L("Christmas decorations"), selection: decorationsBinding) {
                            ForEach(HolidayDecorations.allCases) { option in
                                Text(L(option.label)).tag(option)
                            }
                        }
                        .pickerStyle(.segmented)
                        .disabled(!theme.isChristmasSeason)

                        Rectangle().fill(colors.glassBorder).frame(height: 1)
                        festiveToggle(
                            L("Greeting card on Translate"),
                            isOn: Binding(get: { theme.showsGreetingCard }, set: { theme.showsGreetingCard = $0 })
                        )
                        Rectangle().fill(colors.glassBorder).frame(height: 1)
                        festiveToggle(
                            L("Christmas opening screen"),
                            isOn: Binding(get: { theme.showsFestiveSplash }, set: { theme.showsFestiveSplash = $0 })
                        )
                    }
                    .padding(16)
                    .background(colors.card, in: .rect(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(colors.glassBorder, lineWidth: 1))

                    Text(L("Text size follows your iPhone's settings. With Reduce Motion on, lights stay lit and snow is hidden."))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textMuted)
                        .padding(.horizontal, 4)
                }
                .padding(16)
                .padding(.bottom, 24)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
        }
        .navigationTitle(L("Appearance"))
        .navigationBarTitleDisplayMode(.inline)
    }

    /// Christmas themes appear only during the season, or while one is in use.
    private var visibleThemes: [AppThemeID] {
        AppThemeID.allCases.filter { !$0.isChristmas || theme.isChristmasSeason || theme.theme == $0 }
    }

    private func festiveToggle(_ title: String, isOn: Binding<Bool>) -> some View {
        Toggle(isOn: Binding(
            get: { isOn.wrappedValue },
            set: { value in
                Haptics.light()
                withAnimation(.easeInOut(duration: 0.25)) { isOn.wrappedValue = value }
            }
        )) {
            Text(title)
                .scaledFont(size: 15)
                .foregroundStyle(theme.colors.text)
        }
        .tint(theme.colors.success)
        .frame(minHeight: 44)
        .disabled(!theme.isChristmasSeason)
    }

    private var decorationsBinding: Binding<HolidayDecorations> {
        Binding(
            get: { theme.decorations },
            set: { value in
                Haptics.light()
                withAnimation(.easeInOut(duration: 0.25)) { theme.decorations = value }
            }
        )
    }

    private func sectionTitle(_ text: String) -> some View {
        Text(text)
            .scaledFont(size: 17, weight: .semibold)
            .foregroundStyle(theme.colors.text)
            .padding(.horizontal, 4)
    }

    private func themeRow(_ item: AppThemeID) -> some View {
        let colors = theme.colors
        let selected = theme.theme == item
        return Button {
            Haptics.light()
            withAnimation(.easeInOut(duration: 0.25)) { theme.theme = item }
        } label: {
            HStack(spacing: 14) {
                swatch(item.swatches)
                VStack(alignment: .leading, spacing: 2) {
                    Text(L(item.label))
                        .scaledFont(size: 15, weight: .semibold)
                        .foregroundStyle(colors.text)
                    Text(L(item.subtitle))
                        .scaledFont(size: 13)
                        .foregroundStyle(colors.textSecondary)
                }
                Spacer(minLength: 0)
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .scaledFont(size: 22)
                    .foregroundStyle(selected ? colors.primary : colors.glassBorder)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(minHeight: 64)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func swatch(_ colors: [Color]) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12).fill(colors[0])
            HStack(spacing: 3) {
                ForEach(1..<colors.count, id: \.self) { index in
                    Circle().fill(colors[index]).frame(width: 10, height: 10)
                }
            }
        }
        .frame(width: 48, height: 40)
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(theme.colors.glassBorder, lineWidth: 1))
        .accessibilityHidden(true)
    }
}

/// A live preview of the Christmas look (snowy day, or Christmas night in dark
/// mode) with one tap to switch to it.
private struct ChristmasPreviewCard: View {
    @Environment(ThemeManager.self) private var theme

    var body: some View {
        let night = theme.theme == .christmasNight || (!theme.theme.isChristmas && theme.isDark)
        let palette: ThemeColors = night ? .christmasNight : .christmas
        let target: AppThemeID = night ? .christmasNight : .christmas
        let inUse = theme.theme.isChristmas && theme.decorations != .off
        let canUse = theme.isChristmasSeason

        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                LinearGradient(
                    colors: night
                        ? [palette.backgroundTertiary, palette.background]
                        : [palette.card, palette.background],
                    startPoint: .top,
                    endPoint: .bottom
                )
                SnowfallView(flakeCount: 24, onDarkBackdrop: night, contained: true)
                ChristmasLightsGarland(height: 24, onDarkBackdrop: night)
                HStack(alignment: .bottom, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L("Merry Christmas"))
                            .scaledFont(size: 22, weight: .semibold)
                            .foregroundStyle(palette.text)
                        Text(canUse
                             ? L("Shown from December 1 to January 6.")
                             : L("Comes back on December 1."))
                            .scaledFont(size: 13)
                            .foregroundStyle(palette.textSecondary)
                    }
                    Spacer(minLength: 0)
                    ChristmasTreeView(size: 62, interactive: false)
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 16)
                .frame(maxHeight: .infinity, alignment: .bottom)
            }
            .frame(height: 160)
            .clipped()

            Button {
                Haptics.success()
                withAnimation(.easeInOut(duration: 0.3)) {
                    theme.theme = target
                    if theme.decorations == .off { theme.decorations = .full }
                }
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: inUse ? "checkmark.circle.fill" : "sparkles")
                    Text(inUse ? L("Christmas theme is on") : L("Use Christmas theme"))
                        .scaledFont(size: 16, weight: .semibold)
                }
                .foregroundStyle(inUse ? palette.success : palette.onPrimary)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(inUse ? palette.success.opacity(0.12) : palette.primary)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .disabled(inUse || !canUse)
            .opacity(canUse || inUse ? 1 : 0.5)
        }
        .background(palette.card)
        .clipShape(.rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(palette.glassBorder, lineWidth: 1))
        .shadow(color: .black.opacity(night ? 0.18 : 0.06), radius: 10, y: 4)
        .accessibilityElement(children: .contain)
    }
}
