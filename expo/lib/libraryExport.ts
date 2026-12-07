import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/**
 * Exports for collections, history and conversations, plus "Download my data".
 * Every export says where each translation came from: Verified, AI or Offline.
 */

export type RowSource = 'verified' | 'ai' | 'offline' | 'unknown';

export interface ExportRow {
  front: string;
  back: string;
  from: string;
  to: string;
  source: RowSource;
  /** Milliseconds since epoch. */
  at?: number;
  /** Who spoke, for conversations. */
  speaker?: string;
}

export type ExportFormat = 'pdf' | 'csv' | 'cards' | 'txt' | 'print' | 'json';

export interface ExportJob {
  kind: 'collection' | 'history' | 'conversation';
  title: string;
  rows: ExportRow[];
}

const LOGO = 'https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/fw1kjqxngjk7aalao0jn6';
const LANG: Record<string, string> = { zomi: 'Zomi', english: 'English' };
const SOURCE_LABEL: Record<RowSource, string> = { verified: 'Verified', ai: 'AI', offline: 'Offline', unknown: 'Not recorded' };

const lang = (code: string) => LANG[code] ?? (code ? code[0].toUpperCase() + code.slice(1) : '');

/** Map a translation model name to the source label shown to people. */
export function sourceFromModel(model: string | null | undefined): RowSource {
  if (!model) return 'unknown';
  if (/verified|dictionary|correction|phrase/i.test(model)) return 'verified';
  if (/offline/i.test(model)) return 'offline';
  return 'ai';
}

export function sourceFromString(s: string | null | undefined): RowSource {
  if (s === 'verified' || s === 'ai' || s === 'offline') return s;
  if (s === 'error') return 'unknown';
  return sourceFromModel(s ?? null);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function safeFileName(title: string): string {
  return (title || 'Zomi Translator').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Zomi Translator';
}

function stamp(at?: number): string {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "12 verified · 3 AI" for a header line. */
export function sourceSummary(rows: ExportRow[]): string {
  const count = (s: RowSource) => rows.filter((r) => r.source === s).length;
  const parts = [`${rows.length} ${rows.length === 1 ? 'item' : 'items'}`];
  (['verified', 'ai', 'offline', 'unknown'] as RowSource[]).forEach((s) => {
    const n = count(s);
    if (n) parts.push(`${n} ${SOURCE_LABEL[s]}`);
  });
  return parts.join(' · ');
}

const KIND_LABEL: Record<ExportJob['kind'], string> = {
  collection: 'Study sheet',
  history: 'Translation history',
  conversation: 'Conversation',
};

export function buildHtml(job: ExportJob): string {
  const showTime = job.kind !== 'collection';
  const rows = job.rows
    .map((r, i) => {
      const tag = `<span class="tag ${r.source}">${SOURCE_LABEL[r.source]}</span>`;
      const meta = [r.speaker, showTime ? stamp(r.at) : '', `${lang(r.from)} → ${lang(r.to)}`].filter(Boolean).join(' · ');
      return `<tr><td class="n">${i + 1}</td><td><div class="front">${esc(r.front)}</div><div class="meta">${esc(meta)}</div></td><td><div class="back">${esc(
        r.back
      )}</div>${tag}</td></tr>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(job.title)}</title>
<style>
@page { margin: 16mm 14mm 18mm; }
body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: #1b1e2b; font-size: 11pt; line-height: 1.45; }
header { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #00C8D8; padding-bottom: 10px; margin-bottom: 8px; }
header img { width: 36px; height: 36px; }
.brand { font-size: 9pt; letter-spacing: 1.5px; color: #00A5B5; font-weight: 600; }
h1 { font-size: 17pt; font-weight: 600; margin: 2px 0 0; }
.sub { font-size: 9pt; color: #666; margin: 0 0 14px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td { vertical-align: top; padding: 8px 6px; border-bottom: 1px solid #eee; }
td.n { width: 26px; color: #aaa; font-size: 9pt; }
tr { page-break-inside: avoid; }
.front { font-size: 11.5pt; }
.back { font-size: 12pt; font-weight: 500; color: #0b3b52; margin-bottom: 3px; }
.meta { font-size: 8.5pt; color: #888; margin-top: 2px; }
.tag { display: inline-block; font-size: 8pt; padding: 1px 7px; border-radius: 8px; background: #EEE; color: #555; }
.tag.verified { background: #D7FBEA; color: #046B45; }
.tag.ai { background: #FFF4C2; color: #7A6400; }
.tag.offline { background: #FFE6CC; color: #7A4100; }
footer { margin-top: 16px; font-size: 8.5pt; color: #888; border-top: 1px solid #eee; padding-top: 8px; }
</style></head><body>
<header><img src="${LOGO}"/><div><div class="brand">ZOMI TRANSLATOR · ${esc(KIND_LABEL[job.kind].toUpperCase())}</div><h1>${esc(job.title)}</h1></div></header>
<p class="sub">${esc(sourceSummary(job.rows))} · ${esc(stamp(Date.now()))}</p>
<table>${rows}</table>
<footer>Verified = from the Zomi dictionary. AI = machine translation, not checked yet. · zomitranslator.com</footer>
</body></html>`;
}

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildCsv(job: ExportJob): string {
  const head = ['From language', 'Text', 'To language', 'Translation', 'Source', 'Date'];
  if (job.kind === 'conversation') head.push('Speaker');
  const lines = [head.join(',')];
  for (const r of job.rows) {
    const cells = [lang(r.from), r.front, lang(r.to), r.back, SOURCE_LABEL[r.source], stamp(r.at)];
    if (job.kind === 'conversation') cells.push(r.speaker ?? '');
    lines.push(cells.map(csvCell).join(','));
  }
  // The byte-order mark makes Excel read Zomi tone marks correctly.
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** Tab-separated flashcards: front, back, tag. Imports into most flashcard apps. */
export function buildCards(job: ExportJob): string {
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();
  return job.rows.map((r) => `${clean(r.front)}\t${clean(r.back)}\t${SOURCE_LABEL[r.source]}`).join('\n') + '\n';
}

export function buildText(job: ExportJob): string {
  const lines = [job.title, sourceSummary(job.rows), ''];
  for (const r of job.rows) {
    const meta = [r.speaker, job.kind !== 'collection' ? stamp(r.at) : '', SOURCE_LABEL[r.source]].filter(Boolean).join(' · ');
    lines.push(`${r.front}`, `→ ${r.back}`, `   ${meta}`, '');
  }
  lines.push('Verified = from the Zomi dictionary. AI = machine translation, not checked yet.');
  return lines.join('\n');
}

export async function shareFile(name: string, content: string, mimeType: string, uti?: string): Promise<void> {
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

export async function runExport(job: ExportJob, format: ExportFormat): Promise<void> {
  if (!job.rows.length) throw new Error('Nothing to export yet.');
  const base = safeFileName(job.title);
  switch (format) {
    case 'csv':
      return shareFile(`${base}.csv`, buildCsv(job), 'text/csv', 'public.comma-separated-values-text');
    case 'cards':
      return shareFile(`${base} flashcards.txt`, buildCards(job), 'text/tab-separated-values', 'public.plain-text');
    case 'txt':
      return shareFile(`${base}.txt`, buildText(job), 'text/plain', 'public.plain-text');
    case 'json':
      return shareFile(`${base}.json`, JSON.stringify(job, null, 2), 'application/json', 'public.json');
    case 'print':
      await Print.printAsync({ html: buildHtml(job) });
      return;
    case 'pdf': {
      const html = buildHtml(job);
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `${base}.pdf` });
      return;
    }
  }
}

/** "Download my data": everything the app keeps about the person, as one JSON file. */
export async function exportMyData(data: Record<string, unknown>): Promise<void> {
  const payload = {
    app: 'Zomi Translator',
    exportedAt: new Date().toISOString(),
    note: 'Your history, collections, learning progress, documents list and settings. "source" says whether a translation was Verified (dictionary) or AI.',
    ...data,
  };
  const day = new Date().toISOString().slice(0, 10);
  await shareFile(`Zomi Translator data ${day}.json`, JSON.stringify(payload, null, 2), 'application/json', 'public.json');
}
