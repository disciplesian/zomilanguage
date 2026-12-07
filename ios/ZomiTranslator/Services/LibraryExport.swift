import UIKit

/// Exports for collections, history and single results, matching
/// expo/lib/libraryExport.ts. Every export says where each translation came
/// from: Verified, AI or Offline.
nonisolated enum ExportRowSource: String, Sendable {
    case verified, ai, offline, unknown

    var label: String {
        switch self {
        case .verified: "Verified"
        case .ai: "AI"
        case .offline: "Offline"
        case .unknown: "Not recorded"
        }
    }

    init(_ source: ResultSource?) {
        switch source {
        case .verified: self = .verified
        case .ai: self = .ai
        case .offline: self = .offline
        case nil: self = .unknown
        }
    }

    /// History stores the model name; map it to what people see.
    init(model: String?) {
        guard let model, !model.isEmpty else { self = .unknown; return }
        if model.range(of: "verified|dictionary|correction|phrase", options: [.regularExpression, .caseInsensitive]) != nil {
            self = .verified
        } else if model.range(of: "offline", options: .caseInsensitive) != nil {
            self = .offline
        } else {
            self = .ai
        }
    }
}

nonisolated struct ExportRow: Sendable {
    var front: String
    var back: String
    var from: String
    var to: String
    var source: ExportRowSource
    var at: Date?
}

nonisolated enum ExportFormat: String, CaseIterable, Identifiable, Sendable {
    case pdf, csv, cards, txt, print

    var id: String { rawValue }

    var title: String {
        switch self {
        case .pdf: "PDF"
        case .csv: "Spreadsheet (CSV)"
        case .cards: "Flashcard file"
        case .txt: "Plain text"
        case .print: "Print"
        }
    }

    var subtitle: String {
        switch self {
        case .pdf: "A study sheet to keep or send"
        case .csv: "Opens in Excel, Numbers or Sheets"
        case .cards: "Front and back, for flashcard apps"
        case .txt: "Simple text for any app"
        case .print: "Send to a printer"
        }
    }

    var symbol: String {
        switch self {
        case .pdf: "doc.richtext.fill"
        case .csv: "tablecells.fill"
        case .cards: "rectangle.on.rectangle.angled.fill"
        case .txt: "doc.plaintext.fill"
        case .print: "printer.fill"
        }
    }
}

nonisolated struct ExportJob: Sendable {
    enum Kind: Sendable { case collection, history, single }
    var kind: Kind
    var title: String
    var rows: [ExportRow]

    var formats: [ExportFormat] {
        switch kind {
        case .collection: [.pdf, .csv, .cards, .txt, .print]
        case .history: [.pdf, .csv, .txt, .print]
        case .single: [.pdf, .txt, .print]
        }
    }
}

nonisolated enum LibraryExport {
    private static func lang(_ code: String) -> String {
        switch code {
        case "zomi": "Zomi"
        case "english": "English"
        default: code.prefix(1).uppercased() + code.dropFirst()
        }
    }

    private static func stamp(_ date: Date?) -> String {
        guard let date else { return "" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd HH:mm"
        return f.string(from: date)
    }

    static func summary(_ rows: [ExportRow]) -> String {
        var parts = ["\(rows.count) \(rows.count == 1 ? "item" : "items")"]
        for s in [ExportRowSource.verified, .ai, .offline, .unknown] {
            let n = rows.filter { $0.source == s }.count
            if n > 0 { parts.append("\(n) \(s.label)") }
        }
        return parts.joined(separator: " · ")
    }

    static func safeFileName(_ title: String) -> String {
        let cleaned = title
            .replacingOccurrences(of: #"[\\/:*?"<>|]+"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
        let short = String(cleaned.prefix(60))
        return short.isEmpty ? "Zomi Translator" : short
    }

    private static func esc(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    private static func kindLabel(_ kind: ExportJob.Kind) -> String {
        switch kind {
        case .collection: "STUDY SHEET"
        case .history: "TRANSLATION HISTORY"
        case .single: "TRANSLATION"
        }
    }

    static func html(_ job: ExportJob) -> String {
        let showTime = job.kind != .collection
        let tagStyle: [ExportRowSource: String] = [
            .verified: "background:#D7FBEA;color:#046B45;",
            .ai: "background:#FFF4C2;color:#7A6400;",
            .offline: "background:#FFE6CC;color:#7A4100;",
            .unknown: "background:#EEEEEE;color:#555555;",
        ]
        let rows = job.rows.enumerated().map { i, r in
            let meta = [showTime ? stamp(r.at) : "", "\(lang(r.from)) → \(lang(r.to))"].filter { !$0.isEmpty }.joined(separator: " · ")
            return """
            <tr><td class="n">\(i + 1)</td><td><div class="front">\(esc(r.front))</div><div class="meta">\(esc(meta))</div></td>\
            <td><div class="back">\(esc(r.back))</div><span class="tag" style="\(tagStyle[r.source] ?? "")">\(r.source.label)</span></td></tr>
            """
        }.joined()
        return """
        <!doctype html><html><head><meta charset="utf-8"/><style>
        body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1b1e2b; font-size: 11pt; line-height: 1.45; }
        .head { border-bottom: 2px solid #00C8D8; padding-bottom: 8px; margin-bottom: 8px; }
        .brand { font-size: 9pt; letter-spacing: 1.5px; color: #00A5B5; font-weight: 600; }
        h1 { font-size: 17pt; font-weight: 600; margin: 2px 0 0; }
        .sub { font-size: 9pt; color: #666; margin: 0 0 14px; }
        table { width: 100%; border-collapse: collapse; }
        td { vertical-align: top; padding: 8px 6px; border-bottom: 1px solid #eee; }
        td.n { width: 26px; color: #aaa; font-size: 9pt; }
        .front { font-size: 11.5pt; }
        .back { font-size: 12pt; font-weight: 500; color: #0b3b52; margin-bottom: 3px; }
        .meta { font-size: 8.5pt; color: #888; margin-top: 2px; }
        .tag { display: inline-block; font-size: 8pt; padding: 1px 7px; border-radius: 8px; }
        .foot { margin-top: 16px; font-size: 8.5pt; color: #888; border-top: 1px solid #eee; padding-top: 8px; }
        </style></head><body>
        <div class="head"><div class="brand">ZOMI TRANSLATOR · \(kindLabel(job.kind))</div><h1>\(esc(job.title))</h1></div>
        <p class="sub">\(esc(summary(job.rows))) · \(esc(stamp(Date())))</p>
        <table>\(rows)</table>
        <div class="foot">Verified = from the Zomi dictionary. AI = machine translation, not checked yet. · zomitranslator.com</div>
        </body></html>
        """
    }

    private static func csvCell(_ v: String) -> String {
        v.rangeOfCharacter(from: CharacterSet(charactersIn: "\",\n\r")) != nil
            ? "\"\(v.replacingOccurrences(of: "\"", with: "\"\""))\""
            : v
    }

    static func csv(_ job: ExportJob) -> String {
        var lines = [["From language", "Text", "To language", "Translation", "Source", "Date"].joined(separator: ",")]
        for r in job.rows {
            lines.append([lang(r.from), r.front, lang(r.to), r.back, r.source.label, stamp(r.at)].map(csvCell).joined(separator: ","))
        }
        // The byte-order mark makes Excel read Zomi tone marks correctly.
        return "\u{FEFF}" + lines.joined(separator: "\r\n") + "\r\n"
    }

    /// Tab-separated: front, back, tag. Imports into most flashcard apps.
    static func cards(_ job: ExportJob) -> String {
        func clean(_ s: String) -> String {
            s.replacingOccurrences(of: #"[\t\r\n]+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        }
        return job.rows.map { "\(clean($0.front))\t\(clean($0.back))\t\($0.source.label)" }.joined(separator: "\n") + "\n"
    }

    static func text(_ job: ExportJob) -> String {
        var lines = [job.title, summary(job.rows), ""]
        for r in job.rows {
            let meta = [job.kind != .collection ? stamp(r.at) : "", r.source.label].filter { !$0.isEmpty }.joined(separator: " · ")
            lines.append(contentsOf: [r.front, "→ \(r.back)", "   \(meta)", ""])
        }
        lines.append("Verified = from the Zomi dictionary. AI = machine translation, not checked yet.")
        return lines.joined(separator: "\n")
    }

    /// A4-ish PDF rendered from the same HTML as the other apps.
    @MainActor
    static func pdfData(_ job: ExportJob) -> Data {
        let formatter = UIMarkupTextPrintFormatter(markupText: html(job))
        let renderer = UIPrintPageRenderer()
        renderer.addPrintFormatter(formatter, startingAtPageAt: 0)
        let page = CGRect(x: 0, y: 0, width: 595.2, height: 841.8)
        let printable = page.insetBy(dx: 40, dy: 48)
        renderer.setValue(NSValue(cgRect: page), forKey: "paperRect")
        renderer.setValue(NSValue(cgRect: printable), forKey: "printableRect")
        let data = NSMutableData()
        UIGraphicsBeginPDFContextToData(data, page, nil)
        renderer.prepare(forDrawingPages: NSRange(location: 0, length: renderer.numberOfPages))
        for i in 0..<renderer.numberOfPages {
            UIGraphicsBeginPDFPage()
            renderer.drawPage(at: i, in: UIGraphicsGetPDFContextBounds())
        }
        UIGraphicsEndPDFContext()
        return data as Data
    }

    /// Writes the file to a temporary folder and returns its URL for sharing.
    @MainActor
    static func file(_ job: ExportJob, format: ExportFormat) throws -> URL {
        let base = safeFileName(job.title)
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("exports", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url: URL
        let data: Data
        switch format {
        case .pdf, .print:
            url = dir.appendingPathComponent("\(base).pdf")
            data = pdfData(job)
        case .csv:
            url = dir.appendingPathComponent("\(base).csv")
            data = Data(csv(job).utf8)
        case .cards:
            url = dir.appendingPathComponent("\(base) flashcards.txt")
            data = Data(cards(job).utf8)
        case .txt:
            url = dir.appendingPathComponent("\(base).txt")
            data = Data(text(job).utf8)
        }
        try data.write(to: url, options: .atomic)
        return url
    }

    @MainActor
    static func print(_ job: ExportJob) {
        let controller = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .general
        info.jobName = safeFileName(job.title)
        controller.printInfo = info
        controller.printFormatter = UIMarkupTextPrintFormatter(markupText: html(job))
        controller.present(animated: true)
    }
}
