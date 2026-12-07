import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { StoredDocument } from '@/lib/documents';

/** Export a translated document as PDF, side-by-side PDF, Word or text. */
export type DocumentExportFormat = 'pdf' | 'side' | 'word' | 'txt';

const LOGO = 'https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/fw1kjqxngjk7aalao0jn6';
const LANG: Record<string, string> = { zomi: 'Zomi', english: 'English' };

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function paragraphs(s: string): string {
  return s
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

function safeFileName(title: string): string {
  return (title || 'Document').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Document';
}

function summaryLine(doc: StoredDocument): string {
  const total = doc.sections.reduce((n, s) => n + (s.wordsTotal ?? 0), 0);
  const verified = doc.sections.reduce((n, s) => n + (s.wordsVerified ?? 0), 0);
  const ai = doc.sections.filter((s) => s.kind === 'ai').length;
  const parts = [`${LANG[doc.source] ?? doc.source} → ${LANG[doc.target] ?? doc.target}`];
  if (total > 0) parts.push(`Verified words: ${verified} of ${total}`);
  if (ai > 0) parts.push(`${ai} of ${doc.sections.length} sections used AI`);
  return parts.join(' · ');
}

function buildHtml(doc: StoredDocument, sideBySide: boolean): string {
  const body = sideBySide
    ? `<table class="side"><thead><tr><th>${esc(LANG[doc.source] ?? doc.source)}</th><th>${esc(
        LANG[doc.target] ?? doc.target
      )}</th></tr></thead><tbody>${doc.sections
        .map(
          (s) =>
            `<tr><td>${paragraphs(s.text)}</td><td>${s.translation ? paragraphs(s.translation) : '<p class="muted">Not translated yet</p>'}${
              s.kind === 'ai' ? '<span class="tag">AI</span>' : s.translation ? '<span class="tag ok">Verified</span>' : ''
            }</td></tr>`
        )
        .join('')}</tbody></table>`
    : doc.sections.map((s) => (s.translation ? paragraphs(s.translation) : '<p class="muted">Not translated yet</p>')).join('');

  return `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(doc.title)}</title>
<style>
@page { margin: 18mm 16mm 20mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; color: #777; } }
body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: #1b1e2b; font-size: 11.5pt; line-height: 1.5; }
header { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #00C8D8; padding-bottom: 10px; margin-bottom: 16px; }
header img { width: 36px; height: 36px; }
header .brand { font-size: 9pt; letter-spacing: 1.5px; color: #00A5B5; font-weight: 600; }
h1 { font-size: 17pt; font-weight: 600; margin: 2px 0 0; }
.meta { font-size: 9pt; color: #666; margin-bottom: 14px; }
p { margin: 0 0 10px; }
.muted { color: #999; font-style: italic; }
table.side { width: 100%; border-collapse: collapse; table-layout: fixed; }
table.side th { text-align: left; font-size: 9pt; color: #00A5B5; border-bottom: 1px solid #ddd; padding: 6px; }
table.side td { vertical-align: top; padding: 8px 6px; border-bottom: 1px solid #eee; width: 50%; }
tr { page-break-inside: avoid; }
.tag { display: inline-block; font-size: 8pt; padding: 1px 6px; border-radius: 8px; background: #FFF4C2; color: #7A6400; }
.tag.ok { background: #D7FBEA; color: #046B45; }
footer { margin-top: 18px; font-size: 8.5pt; color: #888; border-top: 1px solid #eee; padding-top: 8px; }
</style></head><body>
<header><img src="${LOGO}"/><div><div class="brand">ZOMI TRANSLATOR</div><h1>${esc(doc.title)}</h1></div></header>
<div class="meta">${esc(summaryLine(doc))}</div>
${body}
<footer>Translated with Zomi Translator · zomitranslator.com</footer>
</body></html>`;
}

function buildText(doc: StoredDocument): string {
  const lines = [doc.title, summaryLine(doc), ''];
  for (const s of doc.sections) lines.push(s.translation ?? '[Not translated yet]', '');
  return lines.join('\n').trim() + '\n';
}

async function shareFile(name: string, content: string, mimeType: string, uti?: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 200);
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, UTI: uti, dialogTitle: name });
}

export async function exportDocument(doc: StoredDocument, format: DocumentExportFormat): Promise<void> {
  const base = safeFileName(doc.title);
  if (format === 'txt') return shareFile(`${base}.txt`, buildText(doc), 'text/plain', 'public.plain-text');
  if (format === 'word') {
    // Word opens HTML saved as .doc with its layout, tables and fonts intact.
    const html = buildHtml(doc, false).replace('<html>', '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">');
    return shareFile(`${base}.doc`, html, 'application/msword', 'com.microsoft.word.doc');
  }
  const html = buildHtml(doc, format === 'side');
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `${base}.pdf` });
}
