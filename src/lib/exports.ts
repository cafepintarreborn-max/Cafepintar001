import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Member } from '../types/community';
import { downloadCsv } from './analytics';

function sanitizeFilename(name: string, ext: string): string {
  const base = name
    .replace(/\.(csv|xlsx|pdf)$/i, '')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${base || 'cafepintar-data'}.${ext}`;
}

export function downloadExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Data';
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Estimate column widths cleanly (bounded 10–42 chars)
  ws['!cols'] = headers.map((h, colIdx) => {
    let maxLen = h.length;
    for (let i = 0; i < Math.min(rows.length, 200); i++) {
      const len = String(rows[i]?.[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(42, Math.max(10, maxLen + 2)) };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  XLSX.writeFile(wb, sanitizeFilename(filename, 'xlsx'));
}

export function downloadPdf(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const orientation = headers.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'pt',
    format: 'a4',
  });

  // Clean editorial header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 76, 69); // #0F4C45
  doc.text('Cafepintar Community Hub', 36, 36);

  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27);
  doc.text(title, 36, 56);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(113, 113, 122);
  const dateStamp = new Date().toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.text(
    `${subtitle ? `${subtitle} · ` : ''}Dicetak ${dateStamp} · ${rows.length.toLocaleString('id-ID')} baris`,
    36,
    70
  );

  // Cap rows gracefully in PDF to avoid browser freeze on 3000+ rows
  const maxPdfRows = 500;
  const displayRows = rows.slice(0, maxPdfRows).map((r) => r.map((c) => String(c ?? '')));

  autoTable(doc, {
    startY: 84,
    head: [headers],
    body: displayRows,
    theme: 'grid',
    styles: {
      fontSize: headers.length > 10 ? 6.5 : 7.5,
      cellPadding: 4,
      overflow: 'linebreak',
      textColor: [39, 39, 42],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [15, 76, 69],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 249, 250],
    },
    margin: { top: 36, right: 32, bottom: 36, left: 32 },
  });

  if (rows.length > maxPdfRows) {
    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? 760;
    doc.setFontSize(8);
    doc.setTextColor(161, 98, 7);
    doc.text(
      `Catatan: PDF dibatasi ${maxPdfRows} baris pertama dari ${rows.length.toLocaleString('id-ID')} total baris. Gunakan unduh Excel atau CSV untuk seluruh data.`,
      36,
      Math.min(doc.internal.pageSize.getHeight() - 20, finalY + 18)
    );
  }

  doc.save(sanitizeFilename(filename, 'pdf'));
}

export function exportDataset(
  format: 'csv' | 'xlsx' | 'pdf',
  options: {
    filename: string;
    sheetName: string;
    title: string;
    subtitle?: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  }
): void {
  if (format === 'csv') {
    downloadCsv(
      sanitizeFilename(options.filename, 'csv'),
      options.headers,
      options.rows
    );
  } else if (format === 'xlsx') {
    downloadExcel(
      options.filename,
      options.sheetName,
      options.headers,
      options.rows
    );
  } else {
    downloadPdf(
      options.filename,
      options.title,
      options.subtitle ?? '',
      options.headers,
      options.rows
    );
  }
}

export function getMemberExportPayload(members: Member[], compactForPdf = false) {
  if (compactForPdf) {
    return {
      headers: [
        'NIA',
        'Nama Lengkap',
        'Jenjang',
        'Aktivasi',
        'Kec. Pembinaan',
        'Alamat Tinggal & RT/RW',
        'Pekerjaan',
        'Penghasilan',
        'Kode UPA',
        'Pembina',
      ],
      rows: members.map((m) => {
        const rtRw = [
          m.rtTinggal ? `RT ${m.rtTinggal}` : '',
          m.rwTinggal ? `RW ${m.rwTinggal}` : '',
        ]
          .filter(Boolean)
          .join('/');
        const tinggalFull = [
          m.alamatLengkapTinggal || '',
          rtRw,
          m.kelurahanTinggal,
          m.kecamatanTinggal,
        ]
          .filter(Boolean)
          .join(', ');
        return [
          m.nia,
          m.namaLengkap,
          m.jenjang,
          m.aktivasi,
          m.kecamatanPembinaan,
          tinggalFull,
          m.pekerjaan,
          m.penghasilan,
          m.kodeUpa,
          m.namaPembimbing,
        ];
      }),
    };
  }

  return {
    headers: [
      'No',
      'NIA',
      'Nama Lengkap',
      'JK',
      'Usia',
      'Jenjang',
      'Usia Jenjang',
      'Aktivasi',
      'Kode Alamat Pembinaan',
      'Provinsi Pembinaan',
      'Kab / Kota Pembinaan',
      'Kecamatan Pembinaan',
      'Kelurahan Pembinaan',
      'Alamat Lengkap Tinggal',
      'RT Tinggal',
      'RW Tinggal',
      'Kode Alamat Tinggal',
      'Provinsi Tinggal',
      'Kab / Kota Tinggal',
      'Kecamatan Tinggal',
      'Kelurahan Tinggal',
      'Kode Alamat KTP',
      'Provinsi KTP',
      'Kab / Kota KTP',
      'Kecamatan KTP',
      'Kelurahan KTP',
      'Kode UPA',
      'Nama Pembimbing/Pembina',
      'PJ UPA',
      'Amanah Struktur',
      'Pendidikan',
      'Pekerjaan',
      'Penghasilan',
      'Asuransi Kesehatan',
      'No HP',
      'Email',
      'Kelengkapan (%)',
      'Diperbarui di Dashboard',
      'Catatan Pembaruan',
    ],
    rows: members.map((m) => [
      m.no,
      m.nia,
      m.namaLengkap,
      m.jk,
      m.usia ?? '',
      m.jenjang,
      m.usiaJenjang ?? '',
      m.aktivasi,
      m.kodeAlamatPembinaan,
      m.provinsiPembinaan,
      m.kabKotaPembinaan,
      m.kecamatanPembinaan,
      m.kelurahanPembinaan,
      m.alamatLengkapTinggal ?? '',
      m.rtTinggal ?? '',
      m.rwTinggal ?? '',
      m.kodeAlamatTinggal,
      m.provinsiTinggal,
      m.kabKotaTinggal,
      m.kecamatanTinggal,
      m.kelurahanTinggal,
      m.kodeAlamatKtp,
      m.provinsiKtp,
      m.kabKotaKtp,
      m.kecamatanKtp,
      m.kelurahanKtp,
      m.kodeUpa,
      m.namaPembimbing,
      m.pjUpa,
      m.amanahStruktur,
      m.pendidikan,
      m.pekerjaan,
      m.penghasilan,
      m.asuransiKesehatan,
      m.noHp,
      m.email,
      m.profileCompleteness,
      m.hasLocalUpdate ? 'Ya' : 'Tidak',
      m.localUpdateCatatan ?? '',
    ]),
  };
}
