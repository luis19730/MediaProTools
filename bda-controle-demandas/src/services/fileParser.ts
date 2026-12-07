import JSZip from 'jszip';

export interface ParsedUploadedFile {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  base64Data?: string;
  dataUrl?: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) return '';
    return docXml
      .replace(/<w:p[^>]*>/g, '\n')
      .replace(/<w:tab[^>]*\/>/g, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return '';
  }
}

export async function parseUploadedFile(file: File): Promise<ParsedUploadedFile> {
  const mimeType = file.type || inferMimeFromName(file.name);
  const buffer = await file.arrayBuffer();
  const isTextLike =
    /^text\//i.test(mimeType) || /\.(txt|md|csv|json|xml|log)$/i.test(file.name);
  const isDocx =
    /wordprocessingml/i.test(mimeType) || /\.docx$/i.test(file.name);

  let extractedText = '';
  if (isTextLike) {
    extractedText = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  } else if (isDocx) {
    extractedText = await extractDocxText(buffer);
  }

  // Para PDF, imagens e arquivos pequenos (< 4MB), gera base64 e dataUrl
  const maxBinaryBytes = 4 * 1024 * 1024;
  let base64Data: string | undefined;
  let dataUrl: string | undefined;

  if (buffer.byteLength <= maxBinaryBytes) {
    base64Data = arrayBufferToBase64(buffer);
    dataUrl = `data:${mimeType};base64,${base64Data}`;
  }

  return {
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
    extractedText,
    base64Data,
    dataUrl,
  };
}

function inferMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.csv')) return 'text/csv';
  return 'text/plain';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
