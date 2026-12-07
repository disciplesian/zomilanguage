import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import JSZip from 'jszip';
import { readFileToText, DocumentError } from '@/lib/documents';

/**
 * Turns a file the person picks into plain text for the document preview.
 * Text and Word (.docx) files are read on the phone; PDFs and photos are read
 * on the server, which only returns their text (nothing is kept).
 */

export type ImportKind = 'pdf' | 'word' | 'text' | 'camera' | 'library';

export interface ImportedText {
  text: string;
  /** File name without its extension, used as the starting title. */
  title: string;
  kind: ImportKind;
}

const WORD_TYPES = [
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
];
const TEXT_TYPES = ['text/plain', 'text/markdown', 'text/*'];

function baseName(name: string | undefined | null): string {
  if (!name) return '';
  return name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 120);
}

async function assetBytes(asset: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === 'web' && asset.file) {
    return new Uint8Array(await asset.file.arrayBuffer());
  }
  const { File } = await import('expo-file-system');
  return new File(asset.uri).bytes();
}

async function assetText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web' && asset.file) return asset.file.text();
  const { File } = await import('expo-file-system');
  return new File(asset.uri).text();
}

async function assetBase64(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web' && asset.file) {
    const bytes = new Uint8Array(await asset.file.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }
  const { File } = await import('expo-file-system');
  return new File(asset.uri).base64();
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

/** Paragraph text of a .docx, one blank line between paragraphs. */
export async function docxToText(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const doc = zip.file('word/document.xml');
  if (!doc) throw new DocumentError('unsupported_file', 'This Word file could not be opened. Save it as .docx and try again.', 0, {});
  const xml = await doc.async('string');
  const paragraphs: string[] = [];
  for (const match of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const p = match[0]
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:(br|cr)\/>/g, '\n');
    const runs = [...p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|(\t)|(\n)/g)]
      .map((m) => (m[1] !== undefined ? decodeXml(m[1]) : m[2] ?? m[3] ?? ''))
      .join('');
    paragraphs.push(runs.trim());
  }
  return paragraphs.filter(Boolean).join('\n\n');
}

/**
 * Opens the picker for one kind of file and returns its text, or null when
 * the person cancels. Throws DocumentError with a readable message otherwise.
 */
export async function importDocument(kind: ImportKind, token: string): Promise<ImportedText | null> {
  if (kind === 'camera' || kind === 'library') {
    if (kind === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        throw new DocumentError('camera_denied', 'Camera access is off. Turn it on in Settings, or choose a photo instead.', 0, {});
      }
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, base64: true };
    const result = kind === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];
    let data = asset.base64 ?? '';
    if (!data && asset.uri) {
      const { File } = await import('expo-file-system');
      data = await new File(asset.uri).base64();
    }
    const mime = (asset.mimeType ?? 'image/jpeg').toLowerCase();
    const text = await readFileToText(token, mime === 'image/jpg' ? 'image/jpeg' : mime, data);
    return { text, title: baseName(asset.fileName) || 'Photo', kind };
  }

  const type = kind === 'pdf' ? ['application/pdf'] : kind === 'word' ? WORD_TYPES : TEXT_TYPES;
  const picked = await DocumentPicker.getDocumentAsync({ type, copyToCacheDirectory: true, multiple: false });
  if (picked.canceled || !picked.assets?.[0]) return null;
  const asset = picked.assets[0];
  const name = asset.name ?? '';
  const lower = name.toLowerCase();
  const title = baseName(name) || 'Document';

  if (kind === 'pdf' || lower.endsWith('.pdf') || asset.mimeType === 'application/pdf') {
    if (asset.size && asset.size > 10 * 1024 * 1024) {
      throw new DocumentError('file_too_large', 'This file is too large. Use a file under 10 MB.', 413, {});
    }
    const text = await readFileToText(token, 'application/pdf', await assetBase64(asset));
    return { text, title, kind: 'pdf' };
  }
  if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
    throw new DocumentError('unsupported_file', 'Older .doc files can\'t be read. Save it as .docx or PDF and try again.', 0, {});
  }
  if (kind === 'word' || lower.endsWith('.docx')) {
    return { text: await docxToText(await assetBytes(asset)), title, kind: 'word' };
  }
  return { text: await assetText(asset), title, kind: 'text' };
}
