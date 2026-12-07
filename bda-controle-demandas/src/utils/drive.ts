import type { DriveItemType } from '../../shared/types';

export function isValidGoogleDriveUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase();
    return (
      host === 'drive.google.com' ||
      host === 'docs.google.com' ||
      host === 'sheets.google.com' ||
      host === 'slides.google.com' ||
      host.endsWith('.drive.google.com')
    );
  } catch {
    return false;
  }
}

export function inferDriveType(rawUrl: string): DriveItemType {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('/folders/')) return 'Pasta';
  if (lower.includes('docs.google.com/document')) return 'Documento';
  if (lower.includes('docs.google.com/spreadsheets') || lower.includes('sheets.google.com')) {
    return 'Planilha';
  }
  if (lower.includes('/file/')) return 'PDF / Arquivo';
  return 'Outro';
}
