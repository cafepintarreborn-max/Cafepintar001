const APPS_SCRIPT_URL_KEY = 'cafepintar_apps_script_url';

export function getSavedAppsScriptUrl(): string {
  try {
    return localStorage.getItem(APPS_SCRIPT_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveAppsScriptUrl(url: string): void {
  try {
    const clean = url.trim();
    if (clean) localStorage.setItem(APPS_SCRIPT_URL_KEY, clean);
    else localStorage.removeItem(APPS_SCRIPT_URL_KEY);
  } catch {
    // Ignore storage issues
  }
}

export function isValidAppsScriptUrl(url: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\/?$/i.test(
    url.trim()
  );
}

export function extractAppsScriptDeploymentId(url: string): string | null {
  const m = url
    .trim()
    .match(/^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec\/?$/i);
  return m?.[1] ?? null;
}

export function buildAppsScriptUrlFromId(deploymentId: string): string | null {
  const clean = deploymentId.trim();
  if (!/^[A-Za-z0-9_-]{15,}$/.test(clean)) return null;
  return `https://script.google.com/macros/s/${clean}/exec`;
}

export interface BridgePingResult {
  ok: boolean;
  message: string;
  spreadsheetTitle?: string;
  tabTitle?: string;
  rowCount?: number;
}

export async function pingAppsScriptBridge(
  scriptUrl: string
): Promise<BridgePingResult> {
  if (!isValidAppsScriptUrl(scriptUrl)) {
    return {
      ok: false,
      message:
        'Format URL tidak valid. Pastikan berawalan https://script.google.com/macros/s/... dan berakhiran /exec',
    };
  }
  const sep = scriptUrl.includes('?') ? '&' : '?';
  const res = await fetch(`${scriptUrl.trim()}${sep}action=ping`, {
    method: 'GET',
    redirect: 'follow',
  });
  if (!res.ok) {
    return {
      ok: false,
      message: `Koneksi gagal (kode HTTP ${res.status}). Pastikan akses Web App diatur ke "Siapa saja" (Anyone).`,
    };
  }
  const json = (await res.json()) as {
    ok?: boolean;
    message?: string;
    spreadsheetTitle?: string;
    tabTitle?: string;
    rowCount?: number;
  };
  if (!json.ok) {
    return {
      ok: false,
      message: json.message || 'Apps Script merespons tetapi belum siap.',
    };
  }
  return {
    ok: true,
    message: 'Terhubung ke Google Sheets!',
    spreadsheetTitle: json.spreadsheetTitle,
    tabTitle: json.tabTitle,
    rowCount: json.rowCount,
  };
}

export interface BridgeSubmitPayload {
  memberKey: string;
  nia: string;
  namaLengkap: string;
  alamatLengkapTinggal?: string;
  rtTinggal?: string;
  rwTinggal?: string;
  kodeAlamatTinggal?: string;
  kelurahanTinggal?: string;
  kecamatanTinggal?: string;
  kabKotaTinggal?: string;
  provinsiTinggal?: string;
  pekerjaan?: string;
  penghasilan?: string;
  pendidikan?: string;
  asuransiKesehatan?: string;
  noHp?: string;
  email?: string;
  catatan?: string;
}

export interface BridgeSubmitResult {
  ok: boolean;
  message: string;
  tabTitle?: string;
  rowNumber?: number;
  updatedFields?: string[];
  addedColumns?: string[];
}

export async function submitViaAppsScriptBridge(
  scriptUrl: string,
  payload: BridgeSubmitPayload
): Promise<BridgeSubmitResult> {
  // Use text/plain so browsers skip CORS preflight OPTIONS request
  const res = await fetch(scriptUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(
      `Gagal mengirim data ke Google Sheets (kode HTTP ${res.status}).`
    );
  }
  const json = (await res.json()) as BridgeSubmitResult;
  if (!json.ok) {
    throw new Error(
      json.message || 'Baris anggota tidak ditemukan atau gagal diperbarui.'
    );
  }
  return json;
}

export const APPS_SCRIPT_BRIDGE_CODE = `// Jembatan Data Cafepintar -> Google Sheets (Anggota, Program & Absensi QR)
// Tempel kode ini di: Ekstensi > Apps Script, lalu Deploy sebagai Aplikasi Web
// Pengaturan Deploy:
// - Jalankan sebagai (Execute as): Saya (Me)
// - Yang memiliki akses (Who has access): Siapa saja (Anyone)

var PROGRAM_SHEET_NAME = 'Program Komunitas';
var ATTENDANCE_SHEET_NAME = 'Absensi Program';

var PROGRAM_HEADERS = [
  'ID', 'Judul Program', 'Kategori', 'Prioritas', 'Status', 'Deskripsi',
  'Sasaran Peserta', 'Target Jenjang JSON', 'Target ID Anggota JSON',
  'Target Nama Anggota JSON', 'Jumlah Target', 'Tanggal Pelaksanaan',
  'Lokasi', 'PIC', 'Pembuat ID', 'Pembuat Nama', 'Dibuat', 'Diperbarui'
];

var ATTENDANCE_HEADERS = [
  'ID', 'Program ID', 'Member Key', 'NIA', 'Nama Lengkap', 'Jenjang',
  'Kode UPA', 'Wilayah', 'Metode', 'Sesuai Sasaran', 'Waktu Hadir', 'Petugas'
];

function normalizeHeader_(h) {
  return String(h || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sanitizeId_(v) {
  return String(v || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

function safeJsonParseArray_(val) {
  try {
    var parsed = JSON.parse(String(val || '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function ensureAppSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sh;
}

function findMemberSheet_(ss) {
  var sheets = ss.getSheets();
  var best = sheets[0];
  var bestScore = -1;
  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    var nm = sh.getName();
    if (nm === PROGRAM_SHEET_NAME || nm === ATTENDANCE_SHEET_NAME) continue;
    var lastCol = Math.max(1, sh.getLastColumn());
    var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(normalizeHeader_);
    var joined = headers.join(' | ');
    var score = sh.getLastRow();
    if (
      joined.indexOf('nama lengkap') !== -1 ||
      joined.indexOf('nia') !== -1 ||
      joined.indexOf('kode upa') !== -1
    ) {
      score += 100000;
    }
    if (score > bestScore) {
      bestScore = score;
      best = sh;
    }
  }
  return best;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function readProgramsFromSheet_(ss) {
  var sh = ss.getSheetByName(PROGRAM_SHEET_NAME);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getDisplayValues();
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var id = String(row[0] || '').trim();
    var title = String(row[1] || '').trim();
    if (!id || !title) continue;
    out.push({
      id: id,
      title: title,
      category: String(row[2] || 'Pendataan'),
      priority: String(row[3] || 'Sedang'),
      status: String(row[4] || 'Rencana'),
      description: String(row[5] || ''),
      targetAudience: String(row[6] || ''),
      targetJenjangs: safeJsonParseArray_(row[7]),
      targetMemberIds: safeJsonParseArray_(row[8]),
      targetMemberNames: safeJsonParseArray_(row[9]),
      targetCount: Number(row[10]) || 0,
      targetDate: String(row[11] || ''),
      location: String(row[12] || ''),
      pic: String(row[13] || ''),
      ownerId: String(row[14] || 'admin'),
      ownerName: String(row[15] || 'Administrator'),
      createdAt: String(row[16] || ''),
      updatedAt: String(row[17] || '')
    });
  }
  return out;
}

function readAttendancesFromSheet_(ss) {
  var sh = ss.getSheetByName(ATTENDANCE_SHEET_NAME);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getDisplayValues();
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var id = String(row[0] || '').trim();
    var programId = String(row[1] || '').trim();
    if (!id || !programId) continue;
    var inTargetRaw = String(row[9] || '').toLowerCase();
    out.push({
      id: id,
      programId: programId,
      memberKey: String(row[2] || ''),
      nia: String(row[3] || ''),
      namaLengkap: String(row[4] || ''),
      jenjang: String(row[5] || ''),
      kodeUpa: String(row[6] || ''),
      wilayah: String(row[7] || ''),
      method: String(row[8] || 'qr') === 'manual' ? 'manual' : 'qr',
      inTarget: inTargetRaw === 'true' || inTargetRaw === 'ya' || inTargetRaw === '1',
      checkedInAt: String(row[10] || ''),
      checkedInBy: String(row[11] || '')
    });
  }
  return out;
}

function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'ping';
    if (action === 'read_app_data') {
      return jsonOut_({
        ok: true,
        spreadsheetTitle: ss.getName(),
        programs: readProgramsFromSheet_(ss),
        attendances: readAttendancesFromSheet_(ss)
      });
    }
    if (action === 'read') {
      var allSheets = ss.getSheets();
      var tabs = [];
      for (var i = 0; i < allSheets.length; i++) {
        var sheet = allSheets[i];
        var lastRow = sheet.getLastRow();
        var lastCol = sheet.getLastColumn();
        var vals = (lastRow > 0 && lastCol > 0)
          ? sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues()
          : [];
        tabs.push({
          title: sheet.getName(),
          values: vals
        });
      }
      return jsonOut_({
        ok: true,
        spreadsheetTitle: ss.getName(),
        tabs: tabs
      });
    }
    var sh = findMemberSheet_(ss);
    return jsonOut_({
      ok: true,
      spreadsheetTitle: ss.getName(),
      tabTitle: sh.getName(),
      rowCount: Math.max(0, sh.getLastRow() - 1)
    });
  } catch (err) {
    return jsonOut_({ ok: false, message: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var data = JSON.parse(raw);
    var action = String(data.action || '').trim();
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // ---- Simpan / Perbarui Program Komunitas ----
    if (action === 'program_upsert') {
      var p = data.program || {};
      var pId = String(p.id || '').trim();
      if (!pId || !p.title) return jsonOut_({ ok: false, message: 'Data program tidak lengkap.' });
      var pSh = ensureAppSheet_(ss, PROGRAM_SHEET_NAME, PROGRAM_HEADERS);
      var pValues = pSh.getDataRange().getDisplayValues();
      var pRowNum = -1;
      for (var pr = 1; pr < pValues.length; pr++) {
        if (String(pValues[pr][0] || '').trim() === pId) {
          pRowNum = pr + 1;
          break;
        }
      }
      var rowArr = [
        pId,
        String(p.title || ''),
        String(p.category || 'Pendataan'),
        String(p.priority || 'Sedang'),
        String(p.status || 'Rencana'),
        String(p.description || ''),
        String(p.targetAudience || ''),
        JSON.stringify(Array.isArray(p.targetJenjangs) ? p.targetJenjangs : []),
        JSON.stringify(Array.isArray(p.targetMemberIds) ? p.targetMemberIds : []),
        JSON.stringify(Array.isArray(p.targetMemberNames) ? p.targetMemberNames : []),
        Number(p.targetCount) || 0,
        String(p.targetDate || ''),
        String(p.location || ''),
        String(p.pic || ''),
        String(p.ownerId || 'admin'),
        String(p.ownerName || 'Administrator'),
        String(p.createdAt || ''),
        String(p.updatedAt || '')
      ];
      if (pRowNum > 0) {
        pSh.getRange(pRowNum, 1, 1, PROGRAM_HEADERS.length).setValues([rowArr]);
      } else {
        pSh.appendRow(rowArr);
      }
      return jsonOut_({ ok: true, message: 'Program tersimpan di Google Sheets.', tabTitle: PROGRAM_SHEET_NAME });
    }

    // ---- Hapus Program & Absensi terkait ----
    if (action === 'program_delete') {
      var delId = String(data.programId || '').trim();
      var pdSh = ss.getSheetByName(PROGRAM_SHEET_NAME);
      if (pdSh && pdSh.getLastRow() >= 2 && delId) {
        var pdVals = pdSh.getDataRange().getDisplayValues();
        for (var dr = pdVals.length - 1; dr >= 1; dr--) {
          if (String(pdVals[dr][0] || '').trim() === delId) {
            pdSh.deleteRow(dr + 1);
          }
        }
      }
      var adSh = ss.getSheetByName(ATTENDANCE_SHEET_NAME);
      if (adSh && adSh.getLastRow() >= 2 && delId) {
        var adVals = adSh.getDataRange().getDisplayValues();
        for (var ar = adVals.length - 1; ar >= 1; ar--) {
          if (String(adVals[ar][1] || '').trim() === delId) {
            adSh.deleteRow(ar + 1);
          }
        }
      }
      return jsonOut_({ ok: true, message: 'Program dihapus dari Google Sheets.' });
    }

    // ---- Tambah Kehadiran Peserta (QR / Manual) ----
    if (action === 'attendance_add') {
      var rec = data.record || {};
      var rId = String(rec.id || '').trim();
      var progId = String(rec.programId || '').trim();
      var memKey = String(rec.memberKey || '').trim();
      var recNia = String(rec.nia || '').trim().toUpperCase();
      if (!rId || !progId || !memKey) {
        return jsonOut_({ ok: false, message: 'Data kehadiran tidak lengkap.' });
      }
      var aSh = ensureAppSheet_(ss, ATTENDANCE_SHEET_NAME, ATTENDANCE_HEADERS);
      var aVals = aSh.getDataRange().getDisplayValues();
      for (var i = 1; i < aVals.length; i++) {
        if (String(aVals[i][1] || '').trim() !== progId) continue;
        var existingKey = String(aVals[i][2] || '').trim();
        var existingNia = String(aVals[i][3] || '').trim().toUpperCase();
        if (existingKey === memKey || (recNia && existingNia === recNia)) {
          return jsonOut_({ ok: true, duplicate: true, message: 'Peserta sudah tercatat hadir.' });
        }
      }
      aSh.appendRow([
        rId,
        progId,
        memKey,
        String(rec.nia || ''),
        String(rec.namaLengkap || ''),
        String(rec.jenjang || ''),
        String(rec.kodeUpa || ''),
        String(rec.wilayah || ''),
        String(rec.method || 'qr'),
        rec.inTarget ? 'Ya' : 'Tidak',
        String(rec.checkedInAt || ''),
        String(rec.checkedInBy || '')
      ]);
      return jsonOut_({ ok: true, duplicate: false, message: 'Kehadiran tersimpan di Google Sheets.', tabTitle: ATTENDANCE_SHEET_NAME });
    }

    // ---- Hapus Satu Data Kehadiran ----
    if (action === 'attendance_delete') {
      var delAttId = String(data.attendanceId || '').trim();
      var axSh = ss.getSheetByName(ATTENDANCE_SHEET_NAME);
      if (axSh && axSh.getLastRow() >= 2 && delAttId) {
        var axVals = axSh.getDataRange().getDisplayValues();
        for (var xr = axVals.length - 1; xr >= 1; xr--) {
          if (String(axVals[xr][0] || '').trim() === delAttId) {
            axSh.deleteRow(xr + 1);
          }
        }
      }
      return jsonOut_({ ok: true, message: 'Data kehadiran dihapus dari Google Sheets.' });
    }

    // ---- Default: Update Data Anggota dari Link WA ----
    var sh = findMemberSheet_(ss);
    var values = sh.getDataRange().getDisplayValues();
    if (values.length < 2) {
      return jsonOut_({ ok: false, message: 'Tab anggota belum berisi data.' });
    }

    var headers = values[0];
    var headerMap = {};
    for (var c = 0; c < headers.length; c++) {
      var key = normalizeHeader_(headers[c]);
      if (key && headerMap[key] === undefined) headerMap[key] = c;
    }

    function findCol(candidates) {
      for (var i = 0; i < candidates.length; i++) {
        var idx = headerMap[normalizeHeader_(candidates[i])];
        if (idx !== undefined) return idx;
      }
      return -1;
    }

    var idCol = findCol(['ID', 'Kode Anggota']);
    var niaCol = findCol(['NIA', 'Nomor Induk', 'No Anggota']);
    var nameCol = findCol(['Nama Lengkap', 'Nama', 'Member']);

    var memberKey = String(data.memberKey || '').trim();
    var sanitizedKey = sanitizeId_(memberKey);
    var nia = String(data.nia || '').trim();
    var nama = String(data.namaLengkap || '').trim().toLowerCase();

    var rowIndex = -1;

    if (idCol >= 0 && memberKey && !/^ROW[_-]\\d+$/i.test(memberKey)) {
      for (var r = 1; r < values.length; r++) {
        var cellId = String(values[r][idCol] || '').trim();
        if (cellId && (cellId === memberKey || sanitizeId_(cellId) === sanitizedKey)) {
          rowIndex = r;
          break;
        }
      }
    }

    if (rowIndex < 0) {
      var m = memberKey.match(/^ROW[_-](\\d+)$/i);
      if (m) {
        var num = Number(m[1]);
        if (num >= 2 && num <= values.length) rowIndex = num - 1;
      }
    }

    if (rowIndex < 0 && niaCol >= 0 && nia) {
      for (var r2 = 1; r2 < values.length; r2++) {
        if (String(values[r2][niaCol] || '').trim() === nia) {
          rowIndex = r2;
          break;
        }
      }
    }

    if (rowIndex < 0 && nameCol >= 0 && nama) {
      for (var r3 = 1; r3 < values.length; r3++) {
        if (String(values[r3][nameCol] || '').trim().toLowerCase() === nama) {
          rowIndex = r3;
          break;
        }
      }
    }

    if (rowIndex < 0) {
      return jsonOut_({
        ok: false,
        message: 'Data anggota tidak ditemukan di Google Sheets. Periksa ID, NIA, atau Nama Lengkap.'
      });
    }

    var rowNumber = rowIndex + 1;
    var specs = [
      { key: 'alamatLengkapTinggal', label: 'Alamat Lengkap Tinggal', cands: ['Alamat Lengkap Tinggal', 'Alamat Tinggal', 'Alamat Lengkap', 'Alamat Domisili'], def: 'Alamat Lengkap Tinggal', create: true },
      { key: 'rtTinggal', label: 'RT Tinggal', cands: ['RT Tinggal', 'RT'], def: 'RT Tinggal', create: true },
      { key: 'rwTinggal', label: 'RW Tinggal', cands: ['RW Tinggal', 'RW'], def: 'RW Tinggal', create: true },
      { key: 'kodeAlamatTinggal', label: 'Kode Alamat Tinggal', cands: ['Kode Alamat Tinggal'], def: 'Kode Alamat Tinggal', create: false },
      { key: 'kelurahanTinggal', label: 'Kelurahan Tinggal', cands: ['Kelurahan Tinggal'], def: 'Kelurahan Tinggal', create: false },
      { key: 'kecamatanTinggal', label: 'Kecamatan Tinggal', cands: ['Kecamatan Tinggal'], def: 'Kecamatan Tinggal', create: false },
      { key: 'kabKotaTinggal', label: 'Kab / Kota Tinggal', cands: ['Kab / Kota Tinggal', 'Kab/Kota Tinggal'], def: 'Kab / Kota Tinggal', create: false },
      { key: 'provinsiTinggal', label: 'Provinsi Tinggal', cands: ['Provinsi Tinggal'], def: 'Provinsi Tinggal', create: false },
      { key: 'pekerjaan', label: 'Pekerjaan', cands: ['Pekerjaan', 'Profesi'], def: 'Pekerjaan', create: false },
      { key: 'penghasilan', label: 'Penghasilan', cands: ['Penghasilan', 'Pendapatan'], def: 'Penghasilan', create: false },
      { key: 'pendidikan', label: 'Pendidikan', cands: ['Pendidikan', 'Pendidikan Terakhir'], def: 'Pendidikan', create: false },
      { key: 'asuransiKesehatan', label: 'Asuransi Kesehatan', cands: ['Asuransi Kesehatan', 'Asuransi', 'BPJS'], def: 'Asuransi Kesehatan', create: false },
      { key: 'noHp', label: 'No HP', cands: ['No HP', 'No. HP', 'HP', 'WhatsApp', 'Telepon'], def: 'No HP', create: false },
      { key: 'email', label: 'Email', cands: ['Email', 'Surel'], def: 'Email', create: false }
    ];

    var addedColumns = [];
    var updatedFields = [];

    for (var s = 0; s < specs.length; s++) {
      var spec = specs[s];
      var val = data[spec.key];
      if (val === undefined || val === null) continue;
      var text = String(val).trim();
      if (!text) continue;

      var col = findCol(spec.cands);
      if (col < 0 && spec.create) {
        col = headers.length;
        headers.push(spec.def);
        headerMap[normalizeHeader_(spec.def)] = col;
        sh.getRange(1, col + 1).setValue(spec.def);
        addedColumns.push(spec.def);
      }
      if (col >= 0) {
        var cell = sh.getRange(rowNumber, col + 1);
        cell.setNumberFormat('@');
        cell.setValue(text);
        updatedFields.push(spec.label);
      }
    }

    var tsCol = findCol(['Waktu Update Terakhir', 'Last Updated']);
    if (tsCol < 0) {
      tsCol = headers.length;
      headers.push('Waktu Update Terakhir');
      headerMap[normalizeHeader_('Waktu Update Terakhir')] = tsCol;
      sh.getRange(1, tsCol + 1).setValue('Waktu Update Terakhir');
      addedColumns.push('Waktu Update Terakhir');
    }
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm');
    sh.getRange(rowNumber, tsCol + 1).setValue(nowStr);

    return jsonOut_({
      ok: true,
      message: 'Data berhasil diperbarui di Google Sheets.',
      tabTitle: sh.getName(),
      rowNumber: rowNumber,
      updatedFields: updatedFields,
      addedColumns: addedColumns
    });
  } catch (err) {
    return jsonOut_({ ok: false, message: String(err) });
  } finally {
    lock.releaseLock();
  }
}`;
