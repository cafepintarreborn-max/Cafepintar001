import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  QrCode,
  Upload,
  Search,
  Trash2,
  RefreshCw,
  FileDown,
  Users,
  ScanLine,
  ClipboardList,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CommunityProgramDoc,
  Member,
  ProgramAttendanceDoc,
} from '../types/community';
import { titleCase } from '../lib/analytics';
import {
  deleteServerProgramAttendance,
  listServerProgramAttendance,
  recordServerProgramAttendance,
} from '../lib/appAuth';
import { getMemberKey } from '../lib/firestoreDb';
import { exportDataset } from '../lib/exports';
import {
  exportPeloporQrPdf,
  parseMemberFromQrPayload,
  type QrContentMode,
} from '../lib/qrHelper';
import { ExportButtons } from './ExportButtons';

interface ProgramAttendanceModalProps {
  open: boolean;
  onClose: () => void;
  program: CommunityProgramDoc;
  allMembers: Member[];
  targetMembers: Member[];
  spreadsheetId?: string;
  isAdmin?: boolean;
  onAttendanceCountChange?: (programId: string, count: number) => void;
}

type ModalTab = 'scan' | 'list' | 'qr-pdf';
type ListFilter = 'ALL' | 'IN_TARGET' | 'OUT_TARGET' | 'ABSENT';

interface ScanFeedback {
  type: 'success' | 'duplicate' | 'error';
  title: string;
  subtitle: string;
  detail?: string;
  timestamp: string;
}

function playFeedbackBeep(kind: 'success' | 'duplicate' | 'error', enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'success') {
      osc.frequency.value = 880;
      osc.type = 'sine';
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    } else if (kind === 'duplicate') {
      osc.frequency.value = 520;
      osc.type = 'triangle';
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.frequency.value = 260;
      osc.type = 'square';
      gain.gain.value = 0.06;
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    }
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function formatTime(d: Date | null): string {
  if (!d) return '-';
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDateTime(d: Date | null): string {
  if (!d) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProgramAttendanceModal({
  open,
  onClose,
  program,
  allMembers,
  targetMembers,
  spreadsheetId,
  isAdmin = false,
  onAttendanceCountChange,
}: ProgramAttendanceModalProps) {
  const [tab, setTab] = useState<ModalTab>('scan');
  const [records, setRecords] = useState<ProgramAttendanceDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Camera scanning state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [processingScan, setProcessingScan] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Manual / USB scanner input
  const [quickInput, setQuickInput] = useState('');
  const [manualSearch, setManualSearch] = useState('');

  // List filter state
  const [listFilter, setListFilter] = useState<ListFilter>('ALL');
  const [listSearch, setListSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // PDF QR export state
  const [qrMode, setQrMode] = useState<QrContentMode>('profile');
  const [pdfProgress, setPdfProgress] = useState<{ current: number; total: number } | null>(null);

  const targetKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const m of targetMembers) {
      s.add(getMemberKey(m));
    }
    return s;
  }, [targetMembers]);

  const onCountChangeRef = useRef(onAttendanceCountChange);
  useEffect(() => {
    onCountChangeRef.current = onAttendanceCountChange;
  }, [onAttendanceCountChange]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await listServerProgramAttendance(program.id);
      setRecords(items);
      onCountChangeRef.current?.(program.id, items.length);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat daftar hadir.'
      );
    } finally {
      setLoading(false);
    }
  }, [program.id]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void listServerProgramAttendance(program.id)
      .then((items) => {
        if (cancelled) return;
        setRecords(items);
        onCountChangeRef.current?.(program.id, items.length);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Gagal memuat daftar hadir.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, program.id, stopCamera]);

  useEffect(() => {
    if (tab !== 'scan' && cameraActive) {
      stopCamera();
    }
  }, [tab, cameraActive, stopCamera]);

  const submitMemberCheckIn = useCallback(
    async (member: Member, method: 'qr' | 'manual') => {
      setProcessingScan(true);
      const memberKey = getMemberKey(member);
      const inTarget = targetMembers.length === 0 ? true : targetKeySet.has(memberKey);
      const wilayah = [
        member.kelurahanTinggal || member.kelurahanPembinaan,
        member.kecamatanTinggal || member.kecamatanPembinaan,
      ]
        .filter(Boolean)
        .map(titleCase)
        .join(', ');

      try {
        const res = await recordServerProgramAttendance(program.id, {
          memberKey,
          nia: member.nia || '',
          namaLengkap: member.namaLengkap,
          jenjang: member.jenjang || '',
          kodeUpa: member.kodeUpa || '',
          wilayah,
          method,
          inTarget,
        });

        const timeLabel = formatTime(res.record.checkedInAt);
        if (res.duplicate) {
          playFeedbackBeep('duplicate', soundEnabled);
          setFeedback({
            type: 'duplicate',
            title: 'Sudah Absen Sebelumnya',
            subtitle: `${res.record.namaLengkap}${res.record.nia ? ` · NIA ${res.record.nia}` : ''}`,
            detail: `Tercatat hadir pada pukul ${timeLabel} (${res.record.method === 'qr' ? 'Scan QR' : 'Manual'})`,
            timestamp: timeLabel,
          });
        } else {
          playFeedbackBeep('success', soundEnabled);
          setRecords((prev) => [res.record, ...prev]);
          onCountChangeRef.current?.(program.id, records.length + 1);
          setFeedback({
            type: 'success',
            title: inTarget ? 'Hadir Tercatat!' : 'Hadir Tercatat (Luar Sasaran)',
            subtitle: `${res.record.namaLengkap}${res.record.nia ? ` · NIA ${res.record.nia}` : ''}`,
            detail: `${titleCase(res.record.jenjang || '-')} · ${wilayah || '-'} · ${timeLabel}`,
            timestamp: timeLabel,
          });
        }
      } catch (err) {
        playFeedbackBeep('error', soundEnabled);
        setFeedback({
          type: 'error',
          title: 'Gagal Mencatat Kehadiran',
          subtitle:
            err instanceof Error ? err.message : 'Terjadi kendala pada server.',
          timestamp: new Date().toLocaleTimeString('id-ID'),
        });
      } finally {
        setProcessingScan(false);
      }
    },
    [
      program.id,
      targetMembers.length,
      targetKeySet,
      soundEnabled,
      records.length,
    ]
  );

  const handleDecodedQr = useCallback(
    async (rawText: string, method: 'qr' | 'manual' = 'qr') => {
      const clean = rawText.trim();
      if (!clean) return;
      const now = Date.now();
      if (
        method === 'qr' &&
        lastScanRef.current.text === clean &&
        now - lastScanRef.current.at < 3200
      ) {
        return;
      }
      lastScanRef.current = { text: clean, at: now };

      const { member, hint } = parseMemberFromQrPayload(clean, allMembers);
      if (!member) {
        playFeedbackBeep('error', soundEnabled);
        setFeedback({
          type: 'error',
          title: 'QR Tidak Dikenali',
          subtitle: hint,
          detail: 'Pastikan QR berasal dari Kartu QR Anggota Cafepintar atau masukkan NIA/Nama secara manual.',
          timestamp: new Date().toLocaleTimeString('id-ID'),
        });
        return;
      }

      await submitMemberCheckIn(member, method);
    },
    [allMembers, soundEnabled, submitMemberCheckIn]
  );

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Browser atau perangkat ini tidak mendukung akses kamera langsung. Gunakan tombol Unggah Foto QR atau kolom Scanner USB / Input NIA di samping.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          await videoRef.current.play();
        }
        setCameraActive(true);

        const tick = () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !streamRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            const width = video.videoWidth;
            const height = video.videoHeight;
            if (width > 0 && height > 0) {
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, width, height);
                const imgData = ctx.getImageData(0, 0, width, height);
                const code = jsQR(imgData.data, width, height, {
                  inversionAttempts: 'dontInvert',
                });
                if (code?.data) {
                  void handleDecodedQr(code.data, 'qr');
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        stopCamera();
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak oleh browser. Izinkan akses kamera di bilah alamat, atau gunakan Unggah Foto QR / Input Manual.'
            : 'Tidak dapat membuka kamera pada perangkat ini. Pastikan kamera tidak sedang dipakai aplikasi lain, atau gunakan Unggah Foto QR / Input Manual.';
        setCameraError(msg);
      }
    },
    [facingMode, stopCamera, handleDecodedQr]
  );

  const handleUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Format gambar tidak valid.'));
        el.src = dataUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia.');
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, img.width, img.height);
      const decoded = jsQR(imageData.data, img.width, img.height, {
        inversionAttempts: 'attemptBoth',
      });

      if (!decoded?.data) {
        playFeedbackBeep('error', soundEnabled);
        setFeedback({
          type: 'error',
          title: 'QR Tidak Terbaca di Gambar',
          subtitle: 'Pastikan foto kode QR jelas, terang, dan tidak terpotong.',
          timestamp: new Date().toLocaleTimeString('id-ID'),
        });
        return;
      }

      await handleDecodedQr(decoded.data, 'qr');
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Gagal Memproses Gambar',
        subtitle:
          err instanceof Error ? err.message : 'Coba gunakan gambar PNG/JPG lain.',
        timestamp: new Date().toLocaleTimeString('id-ID'),
      });
    }
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim() || processingScan) return;
    const raw = quickInput;
    setQuickInput('');
    await handleDecodedQr(raw, raw.includes('NIA:') || raw.includes('update=') ? 'qr' : 'manual');
  };

  const handleDeleteRecord = async (record: ProgramAttendanceDoc) => {
    setDeletingId(record.id);
    try {
      await deleteServerProgramAttendance(program.id, record.id);
      setRecords((prev) => prev.filter((r) => r.id !== record.id));
      onCountChangeRef.current?.(program.id, Math.max(0, records.length - 1));
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal menghapus catatan kehadiran.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const checkedInKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const r of records) {
      s.add(r.memberKey);
    }
    return s;
  }, [records]);

  const checkedInNiaSet = useMemo(() => {
    const s = new Set<string>();
    for (const r of records) {
      if (r.nia.trim()) s.add(r.nia.trim().toUpperCase());
    }
    return s;
  }, [records]);

  const isMemberPresent = useCallback(
    (m: Member) =>
      checkedInKeySet.has(getMemberKey(m)) ||
      (Boolean(m.nia.trim()) && checkedInNiaSet.has(m.nia.trim().toUpperCase())),
    [checkedInKeySet, checkedInNiaSet]
  );

  const absentTargets = useMemo(
    () => targetMembers.filter((m) => !isMemberPresent(m)),
    [targetMembers, isMemberPresent]
  );

  const stats = useMemo(() => {
    const totalPresent = records.length;
    const inTargetPresent = records.filter((r) => r.inTarget).length;
    const outTargetPresent = totalPresent - inTargetPresent;
    const denom = targetMembers.length > 0 ? targetMembers.length : program.targetCount;
    const rate = denom > 0 ? Math.round((inTargetPresent / denom) * 100) : 0;
    return {
      totalPresent,
      inTargetPresent,
      outTargetPresent,
      targetTotal: denom,
      absentCount: absentTargets.length,
      rate: Math.min(100, rate),
    };
  }, [records, targetMembers.length, program.targetCount, absentTargets.length]);

  const manualCandidates = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    if (!q) return [];
    return allMembers
      .filter(
        (m) =>
          m.namaLengkap.toLowerCase().includes(q) ||
          m.nia.toLowerCase().includes(q) ||
          m.kodeUpa.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allMembers, manualSearch]);

  const filteredRecords = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return records.filter((r) => {
      if (listFilter === 'IN_TARGET' && !r.inTarget) return false;
      if (listFilter === 'OUT_TARGET' && r.inTarget) return false;
      if (q) {
        return (
          r.namaLengkap.toLowerCase().includes(q) ||
          r.nia.toLowerCase().includes(q) ||
          r.kodeUpa.toLowerCase().includes(q) ||
          r.wilayah.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [records, listFilter, listSearch]);

  const filteredAbsent = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return absentTargets;
    return absentTargets.filter(
      (m) =>
        m.namaLengkap.toLowerCase().includes(q) ||
        m.nia.toLowerCase().includes(q) ||
        m.kodeUpa.toLowerCase().includes(q)
    );
  }, [absentTargets, listSearch]);

  const handleExportAttendance = (format: 'csv' | 'xlsx' | 'pdf') => {
    const headers = [
      'No',
      'Nama Lengkap',
      'NIA',
      'Jenjang',
      'Kode UPA',
      'Wilayah',
      'Status Sasaran',
      'Metode',
      'Waktu Check-in',
      'Petugas',
    ];
    const rows = records.map((r, i) => [
      i + 1,
      r.namaLengkap,
      r.nia || '-',
      titleCase(r.jenjang || '-'),
      r.kodeUpa || '-',
      r.wilayah || '-',
      r.inTarget ? 'Sesuai Sasaran' : 'Luar Sasaran',
      r.method === 'qr' ? 'Scan QR' : 'Manual',
      formatDateTime(r.checkedInAt),
      r.checkedInBy || '-',
    ]);
    const slug = program.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40);
    exportDataset(format, {
      filename: `absensi-${slug || 'program'}`,
      sheetName: 'Daftar Hadir',
      title: `Daftar Hadir: ${program.title}`,
      subtitle: `${program.targetDate || 'Tanggal Kegiatan'} · ${program.location || '-'} · Total Hadir: ${records.length} orang`,
      headers,
      rows,
    });
  };

  const handleGenerateQrPdf = async () => {
    const exportList = targetMembers.length > 0 ? targetMembers : [];
    if (exportList.length === 0) return;
    setPdfProgress({ current: 0, total: exportList.length });
    try {
      await exportPeloporQrPdf(exportList, {
        title: `QR Peserta: ${program.title}`,
        subtitle: `${exportList.length.toLocaleString('id-ID')} peserta sasaran · ${
          program.targetDate || 'Program Komunitas'
        }`,
        mode: qrMode,
        spreadsheetId,
        onProgress: (current, total) => setPdfProgress({ current, total }),
      });
    } finally {
      setPdfProgress(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 no-print">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={() => {
          stopCamera();
          onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Absensi QR: ${program.title}`}
        className="relative w-full max-w-5xl h-[min(88vh,780px)] flex flex-col bg-white dark:bg-[#161B22] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <QrCode
                className="w-5 h-5 text-[#0F4C45] dark:text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">Absensi QR — {program.title}</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              {program.targetDate ? `Jadwal ${program.targetDate}` : 'Program Komunitas'} ·{' '}
              {program.location || 'Lokasi belum ditentukan'} ·{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {stats.totalPresent.toLocaleString('id-ID')} hadir
              </strong>
              {stats.targetTotal > 0
                ? ` dari ${stats.targetTotal.toLocaleString('id-ID')} target (${stats.rate}%)`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
              title={soundEnabled ? 'Matikan suara beep scan' : 'Aktifkan suara beep scan'}
              aria-label={soundEnabled ? 'Matikan suara beep' : 'Aktifkan suara beep'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label="Tutup jendela absensi QR"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-5 sm:px-6 pt-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1 overflow-x-auto shrink-0">
          {[
            { id: 'scan' as ModalTab, label: 'Scan Registrasi', icon: ScanLine },
            {
              id: 'list' as ModalTab,
              label: `Daftar Hadir (${records.length})`,
              icon: ClipboardList,
            },
            {
              id: 'qr-pdf' as ModalTab,
              label: `QR Peserta (${targetMembers.length})`,
              icon: QrCode,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#0F4C45] text-[#0F4C45] dark:border-emerald-400 dark:text-emerald-400'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-5 sm:p-6 space-y-5">
          {loadError && (
            <div
              role="alert"
              className="px-4 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadAttendance()}
                className="underline font-medium whitespace-nowrap"
              >
                Muat ulang
              </button>
            </div>
          )}

          {/* TAB 1: SCAN REGISTRASI */}
          {tab === 'scan' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Camera Viewport */}
              <div className="lg:col-span-7 space-y-3">
                <div className="relative aspect-[4/3] sm:aspect-video w-full rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                  />
                  <canvas ref={canvasRef} className="hidden" />

                  {cameraActive ? (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-52 h-52 sm:w-60 sm:h-60 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]" />
                      <p className="absolute bottom-3 px-3 py-1 rounded-md bg-black/65 text-[11px] text-white">
                        Arahkan kamera ke kode QR peserta
                      </p>
                    </div>
                  ) : (
                    <div className="p-6 text-center space-y-3 max-w-sm">
                      <QrCode
                        className="w-12 h-12 text-zinc-500 mx-auto"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-medium text-zinc-200">
                        Kamera scanner belum aktif
                      </p>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Klik <strong>Mulai Kamera</strong> untuk scan langsung Kartu QR peserta di meja registrasi, atau unggah foto kode QR.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {cameraActive ? (
                    <>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
                      >
                        <CameraOff className="w-4 h-4" aria-hidden="true" />
                        Hentikan Kamera
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = facingMode === 'environment' ? 'user' : 'environment';
                          setFacingMode(next);
                          void startCamera(next);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Ganti Kamera
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-lg transition-colors"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      Mulai Kamera Scan
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleUploadQrImage(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#0D1117] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Unggah Foto QR
                  </button>
                </div>

                {cameraError && (
                  <p
                    role="alert"
                    className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
                  >
                    {cameraError}
                  </p>
                )}

                {feedback && (
                  <div
                    role="status"
                    className={`p-4 rounded-xl border flex items-start gap-3 ${
                      feedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                        : feedback.type === 'duplicate'
                        ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100'
                        : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                    }`}
                  >
                    {feedback.type === 'success' && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    {feedback.type === 'duplicate' && (
                      <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    )}
                    {feedback.type === 'error' && (
                      <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">{feedback.title}</p>
                      <p className="text-xs font-medium mt-0.5">{feedback.subtitle}</p>
                      {feedback.detail && (
                        <p className="text-[11px] opacity-80 mt-0.5">{feedback.detail}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Quick USB Scanner / Manual Check-in + Recent */}
              <div className="lg:col-span-5 space-y-4">
                <form
                  onSubmit={(e) => void handleQuickSubmit(e)}
                  className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                >
                  <label
                    htmlFor="qr-quick-input"
                    className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                  >
                    Scanner USB / Input Cepat NIA
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="qr-quick-input"
                      type="text"
                      value={quickInput}
                      onChange={(e) => setQuickInput(e.target.value)}
                      placeholder="Arahkan scanner QR atau ketik NIA..."
                      className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-[#0D1117] border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                    <button
                      type="submit"
                      disabled={processingScan || !quickInput.trim()}
                      className="px-3 py-2 text-xs font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-40 rounded-lg whitespace-nowrap"
                    >
                      Check-in
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Mendukung Kartu QR Profil Pelopor, QR Link Update, dan alat scan QR/barcode USB.
                  </p>
                </form>

                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  <label
                    htmlFor="manual-checkin-search"
                    className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                  >
                    Absen Manual (Cari Nama Peserta)
                  </label>
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="manual-checkin-search"
                      type="search"
                      value={manualSearch}
                      onChange={(e) => setManualSearch(e.target.value)}
                      placeholder="Ketik nama, NIA, atau kode UPA..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-[#0D1117] border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>

                  {manualCandidates.length > 0 && (
                    <div className="border border-zinc-200 dark:border-zinc-700 rounded-lg divide-y divide-zinc-100 dark:divide-zinc-800 max-h-44 overflow-y-auto custom-scroll bg-white dark:bg-[#0D1117]">
                      {manualCandidates.map((m) => {
                        const present = isMemberPresent(m);
                        return (
                          <div
                            key={`${m.id}-${m.rowIndex}`}
                            className="px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {m.namaLengkap}
                              </p>
                              <p className="text-[11px] text-zinc-500 font-mono truncate">
                                {m.nia || '-'} · {titleCase(m.jenjang || '-')}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={processingScan}
                              onClick={() => {
                                void submitMemberCheckIn(m, 'manual');
                                setManualSearch('');
                              }}
                              className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 ${
                                present
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                                  : 'bg-[#0F4C45] text-white hover:bg-[#0c3f39]'
                              }`}
                            >
                              {present ? 'Sudah Hadir' : 'Catat Hadir'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Check-in Terbaru
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('list')}
                      className="text-[11px] font-medium text-[#0F4C45] dark:text-emerald-400 hover:underline"
                    >
                      Lihat semua ({records.length})
                    </button>
                  </div>
                  {records.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
                      Belum ada peserta yang melakukan absensi.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                      {records.slice(0, 5).map((r) => (
                        <div
                          key={r.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#0D1117]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {r.namaLengkap}
                            </p>
                            <p className="text-[11px] text-zinc-500 font-mono truncate">
                              {r.nia || '-'} · {formatTime(r.checkedInAt)}
                            </p>
                          </div>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 shrink-0">
                            {r.method === 'qr' ? 'QR' : 'Manual'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DAFTAR HADIR */}
          {tab === 'list' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/60">
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                    Total Hadir
                  </p>
                  <p className="font-display text-2xl font-bold text-emerald-900 dark:text-emerald-100 tabular-nums mt-0.5">
                    {stats.totalPresent.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Target Sasaran
                  </p>
                  <p className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5">
                    {stats.targetTotal.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Tingkat Kehadiran
                  </p>
                  <p className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5">
                    {stats.rate}%
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Belum Hadir (Sasaran)
                  </p>
                  <p className="font-display text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                    {stats.absentCount.toLocaleString('id-ID')}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 max-w-xs">
                    <Search
                      className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder="Cari nama, NIA, wilayah..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C45]"
                    />
                  </div>
                  <select
                    aria-label="Filter daftar hadir"
                    value={listFilter}
                    onChange={(e) => setListFilter(e.target.value as ListFilter)}
                    className="px-2.5 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="ALL">Semua Hadir ({records.length})</option>
                    <option value="IN_TARGET">
                      Sesuai Sasaran ({stats.inTargetPresent})
                    </option>
                    <option value="OUT_TARGET">
                      Luar Sasaran ({stats.outTargetPresent})
                    </option>
                    {targetMembers.length > 0 && (
                      <option value="ABSENT">
                        Belum Hadir ({stats.absentCount})
                      </option>
                    )}
                  </select>
                </div>

                {records.length > 0 && (
                  <ExportButtons
                    compact
                    onCsv={() => handleExportAttendance('csv')}
                    onExcel={() => handleExportAttendance('xlsx')}
                    onPdf={() => handleExportAttendance('pdf')}
                  />
                )}
              </div>

              {loading ? (
                <p className="py-10 text-center text-xs text-zinc-500">
                  Memuat data kehadiran...
                </p>
              ) : listFilter === 'ABSENT' ? (
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[600px]">
                    <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 font-semibold">
                      <tr>
                        <th className="py-2.5 px-4">No</th>
                        <th className="py-2.5 px-4">Nama & NIA</th>
                        <th className="py-2.5 px-4">Jenjang</th>
                        <th className="py-2.5 px-4">UPA</th>
                        <th className="py-2.5 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {filteredAbsent.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-8 text-center text-zinc-500"
                          >
                            Semua peserta sasaran sudah hadir!
                          </td>
                        </tr>
                      ) : (
                        filteredAbsent.slice(0, 200).map((m, i) => (
                          <tr
                            key={`${m.id}-${m.rowIndex}`}
                            className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                          >
                            <td className="py-2.5 px-4 tabular-nums text-zinc-500">
                              {i + 1}
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                                {m.namaLengkap}
                              </p>
                              <p className="font-mono text-[11px] text-zinc-500">
                                {m.nia || '-'}
                              </p>
                            </td>
                            <td className="py-2.5 px-4">{titleCase(m.jenjang)}</td>
                            <td className="py-2.5 px-4 font-mono">
                              {m.kodeUpa || '-'}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                disabled={processingScan}
                                onClick={() => void submitMemberCheckIn(m, 'manual')}
                                className="px-2.5 py-1 text-[11px] font-medium text-white bg-[#0F4C45] hover:bg-[#0c3f39] rounded-md"
                              >
                                Catat Hadir
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                    <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 font-semibold">
                      <tr>
                        <th className="py-2.5 px-4">No</th>
                        <th className="py-2.5 px-4">Nama & NIA</th>
                        <th className="py-2.5 px-4">Jenjang / Wilayah</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4">Waktu Check-in</th>
                        <th className="py-2.5 px-4">Petugas</th>
                        <th className="py-2.5 px-4 text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {filteredRecords.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-10 text-center text-zinc-500"
                          >
                            Belum ada data kehadiran yang sesuai.
                          </td>
                        </tr>
                      ) : (
                        filteredRecords.map((r, i) => (
                          <tr
                            key={r.id}
                            className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                          >
                            <td className="py-2.5 px-4 tabular-nums text-zinc-500">
                              {i + 1}
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                                {r.namaLengkap}
                              </p>
                              <p className="font-mono text-[11px] text-zinc-500">
                                {r.nia || '-'}
                              </p>
                            </td>
                            <td className="py-2.5 px-4">
                              <p>{titleCase(r.jenjang || '-')}</p>
                              <p className="text-[11px] text-zinc-500">
                                {r.wilayah || r.kodeUpa || '-'}
                              </p>
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span
                                className={`font-medium ${
                                  r.inTarget
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {r.inTarget ? 'Hadir' : 'Luar Sasaran'}
                              </span>
                              <span className="text-zinc-400 ml-1">
                                · {r.method === 'qr' ? 'QR' : 'Manual'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                              {formatDateTime(r.checkedInAt)}
                            </td>
                            <td className="py-2.5 px-4">{r.checkedInBy || '-'}</td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                disabled={deletingId === r.id}
                                onClick={() => void handleDeleteRecord(r)}
                                className="p-1 text-zinc-400 hover:text-rose-600 rounded"
                                title={isAdmin ? 'Hapus catatan absensi' : 'Batalkan absensi'}
                                aria-label={`Hapus absensi ${r.namaLengkap}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CETAK PDF KARTU QR PESERTA */}
          {tab === 'qr-pdf' && (
            <div className="max-w-xl mx-auto py-4 space-y-5">
              <div className="text-center space-y-1.5">
                <Users
                  className="w-10 h-10 text-[#0F4C45] dark:text-emerald-400 mx-auto"
                  aria-hidden="true"
                />
                <h3 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                  Cetak Kartu QR Peserta Program
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Unduh PDF Kartu QR berisi <strong>QR Code, Nama, dan NIA</strong> khusus untuk{' '}
                  <strong>{targetMembers.length.toLocaleString('id-ID')} peserta sasaran</strong>{' '}
                  program ini agar dapat langsung di-scan saat registrasi kehadiran.
                </p>
              </div>

              {targetMembers.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 text-center">
                  Program ini belum memiliki daftar peserta sasaran terstruktur. Anda tetap bisa melakukan scan Kartu QR dari tab <strong>Anggota Pelopor</strong> saat registrasi.
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
                  <div>
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-2">
                      Isi Kode QR
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setQrMode('profile')}
                        className={`px-3 py-2 rounded-lg border font-medium transition-colors ${
                          qrMode === 'profile'
                            ? 'bg-[#0F4C45] text-white border-[#0F4C45]'
                            : 'bg-white dark:bg-[#0D1117] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        Profil Anggota
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrMode('update_link')}
                        className={`px-3 py-2 rounded-lg border font-medium transition-colors ${
                          qrMode === 'update_link'
                            ? 'bg-[#0F4C45] text-white border-[#0F4C45]'
                            : 'bg-white dark:bg-[#0D1117] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        Link Update Data
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(pdfProgress)}
                    onClick={() => void handleGenerateQrPdf()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F4C45] hover:bg-[#0c3f39] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <FileDown className="w-4 h-4" aria-hidden="true" />
                    {pdfProgress
                      ? `Membuat PDF (${pdfProgress.current}/${pdfProgress.total})...`
                      : `Unduh PDF Kartu QR (${targetMembers.length.toLocaleString('id-ID')} Peserta)`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
