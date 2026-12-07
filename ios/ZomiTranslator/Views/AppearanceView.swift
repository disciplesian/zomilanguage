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
