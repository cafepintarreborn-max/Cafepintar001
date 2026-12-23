import type { Member } from '../types/community';
import { titleCase } from './analytics';
import {
  extractAppsScriptDeploymentId,
  getSavedAppsScriptUrl,
} from './appsScriptBridge';

export interface WaFieldOptions {
  alamatLengkapRtRw: boolean;
  wilayahTinggal: boolean;
  pekerjaan: boolean;
  penghasilan: boolean;
  pendidikanAsuransi: boolean;
  email: boolean;
}

export const DEFAULT_WA_FIELD_OPTIONS: WaFieldOptions = {
  alamatLengkapRtRw: true,
  wilayahTinggal: true,
  pekerjaan: true,
  penghasilan: true,
  pendidikanAsuransi: false,
  email: false,
};

export function normalizeIndonesianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return null;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

const UPDATE_LINK_STORAGE_KEY = 'cafepintar_update_link_template';
const WA_FIELD_OPTIONS_STORAGE_KEY = 'cafepintar_wa_field_options';
const WA_TEMPLATE_STORAGE_KEY = 'cafepintar_wa_message_template_v2';

export function getSavedUpdateLinkTemplate(): string {
  try {
    return localStorage.getItem(UPDATE_LINK_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveUpdateLinkTemplate(url: string): void {
  try {
    const clean = url.trim();
    if (clean) localStorage.setItem(UPDATE_LINK_STORAGE_KEY, clean);
    else localStorage.removeItem(UPDATE_LINK_STORAGE_KEY);
  } catch {
    // Ignore storage issues
  }
}

export function getSavedWaFieldOptions(): WaFieldOptions {
  try {
    const raw = localStorage.getItem(WA_FIELD_OPTIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_WA_FIELD_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<WaFieldOptions>;
    return {
      alamatLengkapRtRw:
        typeof parsed.alamatLengkapRtRw === 'boolean'
          ? parsed.alamatLengkapRtRw
          : DEFAULT_WA_FIELD_OPTIONS.alamatLengkapRtRw,
      wilayahTinggal:
        typeof parsed.wilayahTinggal === 'boolean'
          ? parsed.wilayahTinggal
          : DEFAULT_WA_FIELD_OPTIONS.wilayahTinggal,
      pekerjaan:
        typeof parsed.pekerjaan === 'boolean'
          ? parsed.pekerjaan
          : DEFAULT_WA_FIELD_OPTIONS.pekerjaan,
      penghasilan:
        typeof parsed.penghasilan === 'boolean'
          ? parsed.penghasilan
          : DEFAULT_WA_FIELD_OPTIONS.penghasilan,
      pendidikanAsuransi:
        typeof parsed.pendidikanAsuransi === 'boolean'
          ? parsed.pendidikanAsuransi
          : DEFAULT_WA_FIELD_OPTIONS.pendidikanAsuransi,
      email:
        typeof parsed.email === 'boolean'
          ? parsed.email
          : DEFAULT_WA_FIELD_OPTIONS.email,
    };
  } catch {
    return DEFAULT_WA_FIELD_OPTIONS;
  }
}

export function saveWaFieldOptions(opts: WaFieldOptions): void {
  try {
    localStorage.setItem(WA_FIELD_OPTIONS_STORAGE_KEY, JSON.stringify(opts));
  } catch {
    // Ignore storage issues
  }
}

export function getSavedWaTemplate(opts?: WaFieldOptions): string {
  try {
    const saved = localStorage.getItem(WA_TEMPLATE_STORAGE_KEY);
    if (saved && saved.trim()) return saved;
  } catch {
    // Ignore
  }
  return buildWaTemplateFromOptions(opts ?? getSavedWaFieldOptions());
}

export function saveWaTemplate(template: string): void {
  try {
    const clean = template.trim();
    if (clean) localStorage.setItem(WA_TEMPLATE_STORAGE_KEY, template);
    else localStorage.removeItem(WA_TEMPLATE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function buildWaUpdatePageUrl(spreadsheetId?: string): string {
  const origin = getPublicAppOrigin();
  const params = new URLSearchParams({ tab: 'wa-update' });
  if (spreadsheetId && spreadsheetId.trim()) {
    params.set('sheet', spreadsheetId.trim());
  }
  return `${origin}/?${params.toString()}`;
}

export function sanitizeMemberKey(member: Pick<Member, 'id' | 'rowIndex'>): string {
  const raw = (member.id || `ROW-${member.rowIndex}`).trim();
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return sanitized || `ROW_${member.rowIndex}`;
}

export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined' || !window.location?.origin) return '';
  const origin = window.location.origin;
  // Convert private AI Studio dev preview host to the shareable public host
  return origin.replace(/^(https?:\/\/)ais-dev-/i, '$1ais-pre-');
}

export function encodeFieldOptionsParam(opts?: Partial<WaFieldOptions>): string {
  if (!opts) return '';
  const keys: string[] = [];
  if (opts.alamatLengkapRtRw) keys.push('alamat');
  if (opts.wilayahTinggal) keys.push('wilayah');
  if (opts.pekerjaan) keys.push('pekerjaan');
  if (opts.penghasilan) keys.push('penghasilan');
  if (opts.pendidikanAsuransi) keys.push('pendidikan');
  if (opts.email) keys.push('email');
  return keys.join(',');
}

export function buildMemberUpdateLink(
  member: Member,
  customLinkTemplate?: string,
  spreadsheetId?: string,
  fieldOpts?: WaFieldOptions,
  appsScriptUrl?: string
): string {
  const tpl = (customLinkTemplate ?? getSavedUpdateLinkTemplate()).trim();
  const memberKey = sanitizeMemberKey(member);

  if (tpl && /^https?:\/\/.+/i.test(tpl)) {
    return tpl
      .replace(/\{id\}/gi, encodeURIComponent(memberKey))
      .replace(/\{nia\}/gi, encodeURIComponent(member.nia || ''))
      .replace(/\{nama\}/gi, encodeURIComponent(member.namaLengkap || ''))
      .replace(/\{kelurahan\}/gi, encodeURIComponent(member.kelurahanTinggal || ''))
      .replace(/\{kecamatan\}/gi, encodeURIComponent(member.kecamatanTinggal || ''));
  }

  // Default: Dedicated Cafepintar Member Update page on shareable host (ais-pre)
  const origin = getPublicAppOrigin();
  const params = new URLSearchParams({
    update: memberKey,
    nia: member.nia || '',
    nama: member.namaLengkap || '',
    kel: member.kelurahanTinggal || '',
    kec: member.kecamatanTinggal || '',
  });
  if (spreadsheetId) {
    params.set('sheet', spreadsheetId);
  }
  const fieldsParam = encodeFieldOptionsParam(fieldOpts);
  if (fieldsParam) {
    params.set('fields', fieldsParam);
  }
  const deploymentId = extractAppsScriptDeploymentId(
    appsScriptUrl ?? getSavedAppsScriptUrl()
  );
  if (deploymentId) {
    params.set('g', deploymentId);
  }
  return `${origin}/?${params.toString()}`;
}

export function buildWaTemplateFromOptions(opts: WaFieldOptions): string {
  const lines: string[] = [];
  if (opts.alamatLengkapRtRw) {
    lines.push('- Alamat Lengkap Tinggal (Jalan/Gang/No. Rumah/Komplek)');
    lines.push('- RT / RW');
  }
  if (opts.wilayahTinggal) {
    lines.push('- Kelurahan / Kecamatan / Kab-Kota');
  }
  if (opts.pekerjaan) {
    lines.push('- Pekerjaan saat ini');
  }
  if (opts.penghasilan) {
    lines.push('- Kisaran Penghasilan');
  }
  if (opts.pendidikanAsuransi) {
    lines.push('- Pendidikan terakhir & Asuransi Kesehatan (BPJS/KIS/dll)');
  }
  if (opts.email) {
    lines.push('- Alamat Email aktif');
  }

  const requestedList =
    lines.length > 0
      ? lines.join('\n')
      : '- Alamat Lengkap Tinggal & RT/RW';

  return [
    'Kepada Ykh,',
    'Bapak/Ibu/Sdr/i. {nama},',
    '',
    "Assalamu'alaikum Wr. Wb.",
    'Dalam rangka pemutakhiran data anggota, kami mencatat data alamat tinggal Anda saat ini: {alamat_tinggal}.',
    '',
    'Mohon berkenan melengkapi atau memperbarui data berikut:',
    requestedList,
    '',
    'Silakan isi langsung melalui tautan berikut:',
    '{link_update}',
    '',
    'Terima kasih atas perhatian dan kerja samanya.',
    'Salam hangat,',
    "Wassalamu'alaikum wr. wb",
    '',
    '',
    'BKAP Pekanbaru',
  ].join('\n');
}

export function formatCurrentTinggalSummary(member: Member): string {
  const rtRw = [
    member.rtTinggal ? `RT ${member.rtTinggal}` : '',
    member.rwTinggal ? `RW ${member.rwTinggal}` : '',
  ]
    .filter(Boolean)
    .join('/');
  const parts = [
    member.alamatLengkapTinggal?.trim() || '',
    rtRw,
    member.kelurahanTinggal ? titleCase(member.kelurahanTinggal) : '',
    member.kecamatanTinggal ? titleCase(member.kecamatanTinggal) : '',
    member.kabKotaTinggal ? titleCase(member.kabKotaTinggal) : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'belum lengkap';
}

export function buildMemberWaMessage(
  member: Member,
  template: string,
  customLinkTemplate?: string,
  spreadsheetId?: string,
  fieldOpts?: WaFieldOptions,
  appsScriptUrl?: string
): string {
  const updateLink = buildMemberUpdateLink(
    member,
    customLinkTemplate,
    spreadsheetId,
    fieldOpts,
    appsScriptUrl
  );
  return template
    .replace(/\{nama\}/gi, member.namaLengkap || 'Bapak/Ibu')
    .replace(/\{nia\}/gi, member.nia || '-')
    .replace(/\{id\}/gi, sanitizeMemberKey(member))
    .replace(/\{jenjang\}/gi, titleCase(member.jenjang || '-'))
    .replace(/\{alamat_tinggal\}/gi, formatCurrentTinggalSummary(member))
    .replace(
      /\{kelurahan_tinggal\}/gi,
      member.kelurahanTinggal ? titleCase(member.kelurahanTinggal) : '-'
    )
    .replace(
      /\{kecamatan_tinggal\}/gi,
      member.kecamatanTinggal ? titleCase(member.kecamatanTinggal) : '-'
    )
    .replace(/\{pekerjaan\}/gi, member.pekerjaan || 'belum terisi')
    .replace(/\{penghasilan\}/gi, member.penghasilan || 'belum terisi')
    .replace(/\{link_update\}/gi, updateLink);
}

export function buildWaUrl(rawPhone: string, message: string): string | null {
  const normalized = normalizeIndonesianPhone(rawPhone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

const WA_SENT_STORAGE_KEY = 'cafepintar_wa_sent_log';

export type WaSentMap = Record<string, string>; // memberKey -> ISO date string

export function loadWaSentLog(): WaSentMap {
  try {
    const raw = localStorage.getItem(WA_SENT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as WaSentMap) : {};
  } catch {
    return {};
  }
}

export function saveWaSentEntry(memberKey: string): WaSentMap {
  const next = { ...loadWaSentLog(), [memberKey]: new Date().toISOString() };
  try {
    localStorage.setItem(WA_SENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota issues
  }
  return next;
}

export function removeWaSentEntry(memberKey: string): WaSentMap {
  const next = { ...loadWaSentLog() };
  delete next[memberKey];
  try {
    localStorage.setItem(WA_SENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
