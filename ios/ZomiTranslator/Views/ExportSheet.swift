import SwiftUI

/// Identifiable wrapper so any screen can present the Export sheet.
struct ExportJobItem: Identifiable {
    let id = UUID()
    let job: ExportJob
}

/// One Export sheet for collections, history and single results: big picture
/// tiles, then the system share sheet (or the print panel).
struct ExportSheet: View {
    let job: ExportJob

    @Environment(ThemeManager.self) private var theme
    @Environment(\.dismiss) private var dismiss
    @State private var share: ShareItems?
    @State private var working: ExportFormat?
    @State private var errorText: String?

    private var colors: ThemeColors { theme.colors }

    var body: some View {
        NavigationStack {
            ZStack {
                AppBackground(colors: colors, isDark: true)
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(job.title)
                                .scaledFont(size: 17, weight: .semibold)
                                .foregroundStyle(colors.text)
                                .lineLimit(2)
                            Text(LibraryExport.summary(job.rows))
                                .scaledFont(size: 13)
                                .foregroundStyle(colors.textSecondary)
                        }
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                            ForEach(job.formats) { format in
                                tile(format)
                            }
                        }
                        if let errorText {
                            Text(errorText)
                                .scaledFont(size: 13, weight: .medium)
                                .foregroundStyle(colors.error)
                        }
                        Label(L("Exports show which parts are verified and which are AI."), systemImage: "checkmark.seal")
                            .scaledFont(size: 12)
                            .foregroundStyle(colors.textMuted)
                    }
                    .padding(20)
                }
            }
            .navigationTitle(L("Export"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L("Close")) { dismiss() }
                }
            }
            .sheet(item: $share) { ShareSheet(items: $0.items) }
        }
        .presentationDetents([.medium, .large])
    }

    private func tile(_ format: ExportFormat) -> some View {
        Button {
            run(format)
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                ZStack {
                    if working == format {
                        ProgressView().tint(colors.primary)
                    } else {
                        Image(systemName: format.symbol)
                            .font(.system(size: 22, weight: .medium))
                            .foregroundStyle(colors.primary)
                    }
                }
                .frame(width: 44, height: 44)
                .background(colors.glassCyan, in: .rect(cornerRadius: 12))
                Text(L(format.title))
                    .scaledFont(size: 15, weight: .semibold)
                    .foregroundStyle(colors.text)
                Text(L(format.subtitle))
                    .scaledFont(size: 12)
                    .foregroundStyle(colors.textSecondary)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(14)
            .frame(maxWidth: .infinity, minHeight: 140, alignment: .topLeading)
            .background(colors.glass, in: .rect(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(colors.glassBorder, lineWidth: 1))
        }
        .buttonStyle(PressableButtonStyle())
        .disabled(working != nil)
    }

    private func run(_ format: ExportFormat) {
        Haptics.light()
        errorText = nil
        if format == .print {
            LibraryExport.print(job)
            return
        }
        working = format
        // Let the spinner draw before the PDF renders on the main thread.
        Task {
            try? await Task.sleep(for: .milliseconds(50))
            do {
                let url = try LibraryExport.file(job, format: format)
                share = ShareItems(items: [url])
                Haptics.success()
            } catch {
                errorText = L("Couldn't make the file. Please try again.")
                Haptics.error()
            }
            working = nil
        }
    }
}
