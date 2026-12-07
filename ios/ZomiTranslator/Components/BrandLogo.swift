import SwiftUI

/// The compact hornbill mark. Shown at the top left of every main screen;
/// tapping it goes back to Translate.
struct BrandLogoButton: View {
    var size: CGFloat = 40
    @Environment(AppRouter.self) private var router

    var body: some View {
        Button {
            Haptics.light()
            router.open(.translate)
        } label: {
            BrandMark(size: size)
                .frame(minWidth: 44, minHeight: 44)
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(L("Zomi Translator"))
        .accessibilityHint(L("Opens Translate"))
    }
}

/// The Zomi Translator logo (hornbills, ZOMI, hibiscus and "Translator") as a rounded tile.
struct BrandMark: View {
    var size: CGFloat = 40

    var body: some View {
        Image("ZomiMark")
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.22, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Screen header with the logo at the top left, a title and an optional tree
/// during the Christmas season.
struct BrandHeader: View {
    let title: String
    let subtitle: String

    @Environment(ThemeManager.self) private var theme

    var body: some View {
        let colors = theme.colors
        HStack(spacing: 12) {
            BrandLogoButton(size: 44)
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .scaledFont(size: 22, weight: .semibold)
                    .foregroundStyle(colors.text)
                    .accessibilityAddTraits(.isHeader)
                Text(subtitle)
                    .scaledFont(size: 15)
                    .foregroundStyle(colors.textSecondary)
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 0)
            if theme.decorations.showsTreeAndSnow {
                ChristmasTreeView(size: 40)
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .padding(.top, 4)
    }
}

extension View {
    /// Puts the hornbill logo at the top left of a screen with a navigation bar.
    func brandLogoToolbar() -> some View {
        toolbar {
            ToolbarItem(placement: .topBarLeading) {
                BrandLogoButton(size: 32)
            }
        }
    }
}
