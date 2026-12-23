import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import type { Member } from '../types/community';
import { titleCase } from './analytics';
import { buildMemberUpdateLink } from './whatsapp';

export type QrContentMode = 'profile' | 'update_link';

export function buildPeloporQrText(
  member: Member,
  mode: QrContentMode,
  spreadsheetId?: string
): string {
  if (mode === 'update_link') {
    return buildMemberUpdateLink(member, undefined, spreadsheetId);
  }

  const rtRw = [
    member.rtTinggal ? `RT ${member.rtTinggal}` : '',
    member.rwTinggal ? `RW ${member.rwTinggal}` : '',
  ]
    .filter(Boolean)
    .join('/');

  const alamatParts = [
    member.alamatLengkapTinggal?.trim() || '',
    rtRw,
    member.kelurahanTinggal ? titleCase(member.kelurahanTinggal) : '',
    member.kecamatanTinggal ? titleCase(member.kecamatanTinggal) : '',
    member.kabKotaTinggal ? titleCase(member.kabKotaTinggal) : '',
  ].filter(Boolean);

  return [
    'ANGGOTA PELOPOR - CAFEPINTAR BKAP PEKANBARU',
    `Nama: ${member.namaLengkap}`,
    `Jenjang: ${titleCase(member.jenjang || '-')}`,
    `NIA: ${member.nia || '-'}`,
    `UPA: ${member.kodeUpa || '-'}`,
    `Pembimbing: ${member.namaPembimbing ? titleCase(member.namaPembimbing) : '-'}`,
    `No HP: ${member.noHp || '-'}`,
    `Alamat Tinggal: ${alamatParts.length > 0 ? alamatParts.join(', ') : '-'}`,
  ].join('\n');
}

export async function generateQrDataUrl(
  text: string,
  size = 240
): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });
}

export async function downloadMemberQrPng(
  member: Member,
  mode: QrContentMode,
  spreadsheetId?: string
): Promise<void> {
  const payload = buildPeloporQrText(member, mode, spreadsheetId);
  const dataUrl = await generateQrDataUrl(payload, 600);
  const safeName = `${member.jenjang || 'pelopor'}-${member.namaLengkap}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `qr-${safeName || 'anggota'}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function exportPeloporQrPdf(
  members: Member[],
  options: {
    title: string;
    subtitle?: string;
    mode: QrContentMode;
    spreadsheetId?: string;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<void> {
  if (members.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginTop = 22;
  const cols = 3;
  const rows = 4;
  const perPage = cols * rows;
  const gapX = 5;
  const gapY = 5;
  const cardW = (pageW - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = (pageH - marginTop - 12 - gapY * (rows - 1)) / rows;

  const drawHeader = (pageNum: number, totalPages: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 76, 69);
    doc.text(options.title, marginX, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const sub =
      options.subtitle ||
      `QR ${
        options.mode === 'update_link' ? 'Link Update Data' : 'Profil Anggota Pelopor'
      } · Cafepintar - BKAP Pekanbaru`;
    doc.text(sub, marginX, 16);
    doc.text(
      `Hal. ${pageNum}/${totalPages}`,
      pageW - marginX,
      11,
      { align: 'right' }
    );
  };

  const totalPages = Math.ceil(members.length / perPage);

  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    const pageIdx = Math.floor(i / perPage);
    const posInPage = i % perPage;

    if (posInPage === 0) {
      if (pageIdx > 0) doc.addPage();
      drawHeader(pageIdx + 1, totalPages);
    }

    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginTop + row * (cardH + gapY);

    // Card border
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5);

    // QR Image
    const qrPayload = buildPeloporQrText(m, options.mode, options.spreadsheetId);
    const dataUrl = await generateQrDataUrl(qrPayload, 280);
    const qrSize = 38;
    const qrX = x + (cardW - qrSize) / 2;
    const qrY = y + 5.5;
    doc.addImage(dataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    // Member Name
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(24, 24, 27);
    const nameLines = (
      doc.splitTextToSize(m.namaLengkap || '-', cardW - 6) as string[]
    ).slice(0, 2);
    doc.text(nameLines, x + cardW / 2, y + 48.5, {
      align: 'center',
    });

    // Member NIA
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(82, 82, 91);
    const niaY = nameLines.length > 1 ? y + 56.5 : y + 53.5;
    doc.text(`NIA: ${m.nia || '-'}`, x + cardW / 2, niaY, {
      align: 'center',
    });

    options.onProgress?.(i + 1, members.length);
  }

  const slug = options.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  doc.save(`kartu-qr-${slug || 'pelopor'}.pdf`);
}

function normalizeMatchToken(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, ' ');
}

function sanitizeKeyForMatch(member: Member): string {
  const raw = (member.id || `ROW-${member.rowIndex}`).trim();
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `ROW_${member.rowIndex}`;
}

export function parseMemberFromQrPayload(
  rawText: string,
  members: Member[]
): { member: Member | null; hint: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return { member: null, hint: 'Kode QR kosong.' };

  let candidateNia = '';
  let candidateKey = '';
  let candidateName = '';

  // 1. Check URL format (update_link QR mode: /?update=...&nia=...&nama=...)
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('update=')) {
    try {
      const parsedUrl = new URL(
        /^https?:\/\//i.test(trimmed) ? trimmed : `https://example.local/${trimmed.replace(/^\//, '')}`
      );
      candidateKey = (parsedUrl.searchParams.get('update') || '').trim();
      candidateNia = (parsedUrl.searchParams.get('nia') || '').trim();
      candidateName = (parsedUrl.searchParams.get('nama') || '').trim();
    } catch {
      // Fallback to text parsing below
    }
  }

  // 2. Check JSON format
  if (!candidateKey && !candidateNia && trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (typeof obj.id === 'string') candidateKey = obj.id.trim();
      if (typeof obj.memberKey === 'string') candidateKey = obj.memberKey.trim();
      if (typeof obj.nia === 'string') candidateNia = obj.nia.trim();
      if (typeof obj.nama === 'string') candidateName = obj.nama.trim();
      if (typeof obj.namaLengkap === 'string') candidateName = obj.namaLengkap.trim();
    } catch {
      // Not valid JSON
    }
  }

  // 3. Check Cafepintar profile card text format ("NIA: ...", "Nama: ...")
  if (!candidateNia) {
    const niaMatch = trimmed.match(/^\s*NIA\s*:\s*(.+)$/im);
    if (niaMatch?.[1] && niaMatch[1].trim() !== '-') {
      candidateNia = niaMatch[1].trim();
    }
  }
  if (!candidateName) {
    const nameMatch = trimmed.match(/^\s*Nama\s*:\s*(.+)$/im);
    if (nameMatch?.[1] && nameMatch[1].trim() !== '-') {
      candidateName = nameMatch[1].trim();
    }
  }

  // 4. Match against member list (priority: NIA -> ID/Key -> exact Name)
  const niaNorm = normalizeMatchToken(candidateNia);
  if (niaNorm && niaNorm !== '-') {
    const foundByNia = members.find((m) => normalizeMatchToken(m.nia) === niaNorm);
    if (foundByNia) return { member: foundByNia, hint: `NIA ${foundByNia.nia}` };
  }

  const keyNorm = normalizeMatchToken(candidateKey);
  if (keyNorm) {
    const foundByKey = members.find(
      (m) =>
        normalizeMatchToken(m.id) === keyNorm ||
        normalizeMatchToken(sanitizeKeyForMatch(m)) === keyNorm
    );
    if (foundByKey) return { member: foundByKey, hint: `ID ${foundByKey.id || keyNorm}` };
  }

  const nameNorm = normalizeMatchToken(candidateName);
  if (nameNorm && nameNorm !== '-') {
    const foundByName = members.find(
      (m) => normalizeMatchToken(m.namaLengkap) === nameNorm
    );
    if (foundByName) return { member: foundByName, hint: foundByName.namaLengkap };
  }

  // 5. Fallback: raw scanned text itself (USB barcode scanner / manual NIA/ID/Name)
  const rawNorm = normalizeMatchToken(trimmed);
  const directHit = members.find(
    (m) =>
      (m.nia && normalizeMatchToken(m.nia) === rawNorm) ||
      (m.id && normalizeMatchToken(m.id) === rawNorm) ||
      normalizeMatchToken(sanitizeKeyForMatch(m)) === rawNorm ||
      normalizeMatchToken(m.namaLengkap) === rawNorm
  );
  if (directHit) {
    return { member: directHit, hint: directHit.nia || directHit.namaLengkap };
  }

  const preview = candidateName || candidateNia || candidateKey || trimmed.slice(0, 48);
  return {
    member: null,
    hint: `Tidak ditemukan di data anggota: "${preview}"`,
  };
}
