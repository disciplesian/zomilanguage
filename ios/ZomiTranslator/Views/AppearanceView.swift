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
                        ForEach(Array(AppThemeID.allCases.enumerated()), id: \.element) { index, item in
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
                            }
                        }
                        Picker(L("Christmas decorations"), selection: decorationsBinding) {
                            ForEach(HolidayDecorations.allCases) { option in
                                Text(L(option.label)).tag(option)
                            }
                        }
                        .pickerStyle(.segmented)
                        .disabled(!theme.isChristmasSeason)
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
                    .font(.system(size: 22))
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
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.black.opacity(0.08), lineWidth: 1))
        .accessibilityHidden(true)
    }
}

/// A live preview of the Christmas look: lights, snow and the tree on pine green,
/// with one tap to switch to the Christmas theme.
private struct ChristmasPreviewCard: View {
    @Environment(ThemeManager.self) private var theme

    private let pine = Color(hex: 0x0E2419)
    private let pineLight = Color(hex: 0x183A29)
    private let cream = Color(hex: 0xF6EBD3)
    private let berry = Color(hex: 0xD23B45)

    var body: some View {
        let inUse = theme.theme == .christmas && theme.decorations != .off
        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                LinearGradient(colors: [pineLight, pine], startPoint: .top, endPoint: .bottom)
                SnowfallView(flakeCount: 18, onDarkBackdrop: true, contained: true)
                ChristmasLightsGarland(height: 26, onDarkBackdrop: true)
                HStack(alignment: .bottom, spacing: 14) {
                    ChristmasTreeView(size: 58)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L("Merry Christmas"))
                            .scaledFont(size: 22, weight: .semibold)
                            .foregroundStyle(cream)
                        Text(theme.isChristmasSeason
                             ? L("Shown from December 1 to January 6.")
                             : L("Comes back on December 1."))
                            .scaledFont(size: 13)
                            .foregroundStyle(cream.opacity(0.75))
                    }
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 16)
                .frame(maxHeight: .infinity, alignment: .bottom)
            }
            .frame(height: 150)
            .clipped()

            Button {
                Haptics.success()
                withAnimation(.easeInOut(duration: 0.3)) {
                    theme.theme = .christmas
                    if theme.decorations == .off { theme.decorations = .full }
                }
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: inUse ? "checkmark.circle.fill" : "sparkles")
                    Text(inUse ? L("Christmas theme is on") : L("Use Christmas theme"))
                        .scaledFont(size: 16, weight: .semibold)
                }
                .foregroundStyle(inUse ? cream.opacity(0.8) : .white)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(inUse ? pineLight : berry)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .disabled(inUse)
        }
        .clipShape(.rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.black.opacity(0.10), lineWidth: 1))
        .shadow(color: .black.opacity(0.08), radius: 10, y: 4)
        .accessibilityElement(children: .contain)
    }
}
