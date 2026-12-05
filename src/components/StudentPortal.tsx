import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Expand,
  Flag,
  Info,
  LayoutGrid,
  LogIn,
  LogOut,
  PenTool,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { PublicExamItem, StudentQuestion } from '../types.ts';
import { apiJson, getWebSocketUrl } from '../utils/api.ts';
import defaultLogoAsset from '../assets/images/school_emblem_logo_1796399694258.jpg';
import campusBackdropAsset from '../assets/images/school_campus_backdrop_1796399695618.jpg';
import { MathContent } from './MathContent.tsx';
import { ScratchpadCanvas } from './ScratchpadCanvas.tsx';

interface StudentBootstrap {
  settings: {
    logoUrl: string;
    namaSekolah: string;
    subJudulSekolah: string;
    namaUjianAktif: string;
    tahunAjaran: string;
    footerText: string;
    tampilkanSkorSiswa: 'YA' | 'TIDAK';
    maxPelanggaran: number;
  };
  classes: string[];
}

interface StudentPortalProps {
  onOpenAdmin: () => void;
  notify: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type Stage = 'briefing' | 'login' | 'exam' | 'result';
type AnswerValue = string | string[] | Record<string, string>;

const DEFAULT_LOGO = defaultLogoAsset;
const BACKDROP_IMG = campusBackdropAsset;

function resolveLogoUrl(url?: string): string {
  if (!url || url.startsWith('/src/assets/images/school_emblem_logo')) {
    return DEFAULT_LOGO;
  }
  return url;
}

export function StudentPortal({ onOpenAdmin, notify }: StudentPortalProps) {
  const [stage, setStage] = useState<Stage>('briefing');
  const [bootstrap, setBootstrap] = useState<StudentBootstrap>({
    settings: {
      logoUrl: DEFAULT_LOGO,
      namaSekolah: 'SMP AL FALAH',
      subJudulSekolah: 'KARANGHARJO - SILO - JEMBER',
      namaUjianAktif: 'ASESMEN SUMATIF AKHIR SEMESTER (ASAS) - GANJIL',
      tahunAjaran: '2026/2027',
      footerText: '@2026-SMP AL FALAH - Silo | by : OPS SMPA',
      tampilkanSkorSiswa: 'YA',
      maxPelanggaran: 3,
    },
    classes: ['7A', '7B', '7C', '7D', '8A', '8B', '8C', '8D', '9A', '9B', '9C', '9D'],
  });

  // Login form state
  const [nama, setNama] = useState('');
  const [kelas, setKelas] = useState('');
  const [activeExams, setActiveExams] = useState<PublicExamItem[]>([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [loadingExams, setLoadingExams] = useState(false);
  const [startingExam, setStartingExam] = useState(false);

  // Active exam state
  const [sessionId, setSessionId] = useState('');
  const [currentExam, setCurrentExam] = useState<PublicExamItem | null>(null);
  const [questions, setQuestions] = useState<StudentQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [raguMap, setRaguMap] = useState<Record<number, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [showNavGrid, setShowNavGrid] = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Security / Fullscreen violation state
  const [violations, setViolations] = useState(0);
  const [showViolationModal, setShowViolationModal] = useState(false);
  const [violationCountdown, setViolationCountdown] = useState(10);
  const [violationReason, setViolationReason] = useState(
    'Anda keluar dari mode Layar Penuh (Full Screen).'
  );
  const [forcedNotice, setForcedNotice] = useState<string | null>(null);
  const [showInfoModal, setShowInfoModal] = useState(false);

  // Result state
  const [resultData, setResultData] = useState<{
    nilai: number;
    jumlahBenar: number;
    totalSoal: number;
    tampilkanSkorSiswa: 'YA' | 'TIDAK';
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const submittingRef = useRef(false);
  const warn10MinRef = useRef(false);
  const answersRef = useRef(answers);
  const violationsRef = useRef(violations);
  const showViolationModalRef = useRef(showViolationModal);
  answersRef.current = answers;
  violationsRef.current = violations;
  showViolationModalRef.current = showViolationModal;

  useEffect(() => {
    apiJson<StudentBootstrap>('/api/public/bootstrap')
      .then((data) => setBootstrap(data))
      .catch(() => {});
  }, []);

  const enterFullscreen = useCallback(() => {
    const el = document.documentElement;
    if (document.fullscreenElement) return;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitFullscreenSafe = useCallback(() => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const countAnswered = useCallback(
    (ansMap: Record<string, AnswerValue>, qList: StudentQuestion[]) => {
      let c = 0;
      for (const q of qList) {
        const val = ansMap[String(q.id)];
        if (Array.isArray(val)) {
          if (val.length > 0) c++;
        } else if (typeof val === 'object' && val !== null) {
          if (Object.values(val).some((v) => String(v || '').trim() !== '')) c++;
        } else if (String(val || '').trim() !== '') {
          c++;
        }
      }
      return c;
    },
    []
  );

  const submitExamNow = useCallback(
    async (reasonMessage?: string) => {
      if (submittingRef.current || !currentExam) return;
      submittingRef.current = true;
      setSubmitting(true);
      setShowConfirmModal(false);
      setShowViolationModal(false);
      setShowScratchpad(false);
      if (reasonMessage) setForcedNotice(reasonMessage);

      try {
        const res = await apiJson<{
          ok: boolean;
          nilai: number;
          jumlahBenar: number;
          totalSoal: number;
          tampilkanSkorSiswa: 'YA' | 'TIDAK';
        }>('/api/public/exams/submit', {
          method: 'POST',
          body: {
            sessionId,
            nama,
            kelas,
            mapel: currentExam.mapel,
            answers: answersRef.current,
            pelanggaran: violationsRef.current,
          },
        });
        setResultData(res);
        setStage('result');
        wsRef.current?.close();
        wsRef.current = null;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal mengirim jawaban.', 'error');
        submittingRef.current = false;
      } finally {
        setSubmitting(false);
      }
    },
    [currentExam, kelas, nama, notify, sessionId]
  );

  const resetToBriefing = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    exitFullscreenSafe();
    submittingRef.current = false;
    setStage('briefing');
    setQuestions([]);
    setAnswers({});
    setRaguMap({});
    setCurrentExam(null);
    setSessionId('');
    setViolations(0);
    setShowViolationModal(false);
    setShowConfirmModal(false);
    setShowScratchpad(false);
    setResultData(null);
    setTokenInput('');
    setSelectedExamId('');
  }, [exitFullscreenSafe]);

  // WebSocket live connection during exam (with automatic HTTP heartbeat fallback for serverless hosts)
  useEffect(() => {
    if (stage !== 'exam' || !sessionId || !currentExam) return;

    let closedByCleanExit = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let failCount = 0;

    const sendHttpHeartbeat = () => {
      apiJson<{ ok: boolean; command?: string }>('/api/public/exams/heartbeat', {
        method: 'POST',
        body: {
          sessionId,
          nama,
          kelas,
          mapel: currentExam.mapel,
          terjawab: countAnswered(answersRef.current, questions),
          totalSoal: questions.length,
          pelanggaran: violationsRef.current,
        },
      })
        .then((res) => {
          if (res.command === 'RESET') {
            notify('Sesi ujian Anda telah direset oleh Admin/Proktor.', 'warning');
            resetToBriefing();
          } else if (res.command === 'SELESAI_PAKSA') {
            submitExamNow('Admin/Proktor mengakhiri sesi ujian Anda. Jawaban telah dikumpulkan.');
          }
        })
        .catch(() => {});
    };

    const connect = () => {
      if (closedByCleanExit || failCount >= 2) return;
      let opened = false;
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        opened = true;
        failCount = 0;
        ws.send(
          JSON.stringify({
            type: 'student:join',
            sessionId,
            nama,
            kelas,
            mapel: currentExam.mapel,
            terjawab: countAnswered(answersRef.current, questions),
            totalSoal: questions.length,
            pelanggaran: violationsRef.current,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as { type?: string; command?: string };
          if (msg.type === 'exam:command') {
            if (msg.command === 'RESET') {
              notify('Sesi ujian Anda telah direset oleh Admin/Proktor.', 'warning');
              resetToBriefing();
            } else if (msg.command === 'SELESAI_PAKSA') {
              submitExamNow('Admin/Proktor mengakhiri sesi ujian Anda. Jawaban telah dikumpulkan.');
            }
          }
        } catch {
          // Ignore invalid messages
        }
      };

      ws.onclose = () => {
        if (!opened) failCount++;
        if (!closedByCleanExit && failCount < 2) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();

    heartbeatTimer = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'student:heartbeat',
            sessionId,
            nama,
            kelas,
            mapel: currentExam.mapel,
            terjawab: countAnswered(answersRef.current, questions),
            totalSoal: questions.length,
            pelanggaran: violationsRef.current,
          })
        );
      } else {
        sendHttpHeartbeat();
      }
    }, 10000);

    return () => {
      closedByCleanExit = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [stage, sessionId, currentExam, nama, kelas, questions, countAnswered, notify, resetToBriefing, submitExamNow]);

  // Push immediate progress delta whenever answers or violations change
  useEffect(() => {
    if (stage !== 'exam' || !sessionId || !currentExam) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'student:heartbeat',
          sessionId,
          nama,
          kelas,
          mapel: currentExam.mapel,
          terjawab: countAnswered(answers, questions),
          totalSoal: questions.length,
          pelanggaran: violations,
        })
      );
    }
  }, [answers, violations, stage, sessionId, currentExam, nama, kelas, questions, countAnswered]);

  // Countdown timer
  useEffect(() => {
    if (stage !== 'exam') return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          submitExamNow('Waktu ujian telah habis! Jawaban dikirim otomatis.');
          return 0;
        }
        const next = prev - 1;
        if (next === 600 && !warn10MinRef.current) {
          warn10MinRef.current = true;
          notify('Perhatian: Sisa waktu ujian tinggal 10 menit lagi!', 'warning');
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [stage, notify, submitExamNow]);

  // Fullscreen & Anti-Cheat monitor strictly active while student is in exam stage
  useEffect(() => {
    if (stage !== 'exam') return;

    const triggerViolationPrompt = (reason: string) => {
      if (submittingRef.current) return;
      setViolationReason(reason);
      if (!showViolationModalRef.current) {
        setViolationCountdown(10);
        setShowViolationModal(true);
      }
    };

    const initialCheck = window.setTimeout(() => {
      if (!document.fullscreenElement && !submittingRef.current) {
        triggerViolationPrompt('Ujian wajib dijalankan dalam mode Layar Penuh (Full Screen).');
      }
    }, 450);

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && !submittingRef.current) {
        triggerViolationPrompt('Anda keluar dari mode Layar Penuh (Full Screen).');
      } else if (document.fullscreenElement && !document.hidden) {
        setShowViolationModal(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden && !submittingRef.current) {
        triggerViolationPrompt('Anda terdeteksi berpindah tab atau meminimalkan jendela ujian.');
      }
    };

    const handleWindowBlur = () => {
      if (!submittingRef.current) {
        triggerViolationPrompt('Fokus layar ujian berpindah ke aplikasi atau jendela lain.');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isDevOrCheatShortcut =
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (ctrlOrMeta && (key === 'u' || key === 'p' || key === 's' || key === 'c' || key === 'x'));
      if (isDevOrCheatShortcut) {
        e.preventDefault();
        e.stopPropagation();
        notify('Pintasan keyboard dinonaktifkan selama ujian berlangsung.', 'warning');
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      clearTimeout(initialCheck);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [stage, notify]);

  // Violation countdown when out of fullscreen / left exam screen
  useEffect(() => {
    if (!showViolationModal || stage !== 'exam') return;
    const timer = window.setInterval(() => {
      setViolationCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setShowViolationModal(false);
          const nextViolations = violationsRef.current + 1;
          setViolations(nextViolations);
          const maxV = bootstrap.settings.maxPelanggaran || 3;
          if (nextViolations >= maxV) {
            submitExamNow(`Batas pelanggaran (${maxV}x) tercapai. Ujian dihentikan & jawaban dikirim otomatis.`);
          } else {
            notify(`Pelanggaran ke-${nextViolations} dari ${maxV} dicatat & dilaporkan ke Pengawas.`, 'error');
            window.setTimeout(() => {
              if ((!document.fullscreenElement || document.hidden) && !submittingRef.current) {
                setViolationReason('Segera kembali ke mode Layar Penuh untuk melanjutkan ujian.');
                setViolationCountdown(10);
                setShowViolationModal(true);
              }
            }, 500);
          }
          return 10;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [showViolationModal, stage, bootstrap.settings.maxPelanggaran, notify, submitExamNow]);

  const handleKelasChange = async (nextKelas: string) => {
    setKelas(nextKelas);
    setSelectedExamId('');
    setActiveExams([]);
    if (!nextKelas) return;
    setLoadingExams(true);
    try {
      const res = await apiJson<{ exams: PublicExamItem[] }>(
        `/api/public/exams?kelas=${encodeURIComponent(nextKelas)}`
      );
      setActiveExams(res.exams);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat jadwal ujian.', 'error');
    } finally {
      setLoadingExams(false);
    }
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim() || !kelas || !selectedExamId || !tokenInput.trim()) {
      notify('Lengkapi seluruh data peserta dan token ujian.', 'warning');
      return;
    }
    // Call fullscreen synchronously inside the click/submit user gesture
    enterFullscreen();
    setStartingExam(true);
    try {
      const res = await apiJson<{
        sessionId: string;
        exam: PublicExamItem;
        questions: StudentQuestion[];
      }>('/api/public/exams/start', {
        method: 'POST',
        body: {
          nama: nama.trim(),
          kelas,
          examId: Number(selectedExamId),
          token: tokenInput.trim().toUpperCase(),
        },
      });

      const initialAns: Record<string, AnswerValue> = {};
      for (const q of res.questions) {
        initialAns[String(q.id)] = q.tipe === 'PG_Komplek' ? [] : q.tipe === 'BS' ? {} : '';
      }

      setSessionId(res.sessionId);
      setCurrentExam(res.exam);
      setQuestions(res.questions);
      setAnswers(initialAns);
      setRaguMap({});
      setCurrentIndex(0);
      setViolations(0);
      setForcedNotice(null);
      warn10MinRef.current = false;
      submittingRef.current = false;
      setSecondsLeft((Number(res.exam.durasi) || 90) * 60);
      setStage('exam');
      enterFullscreen();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memulai ujian.', 'error');
    } finally {
      setStartingExam(false);
    }
  };

  const activeQuestion = questions[currentIndex];
  const isMathExam = useMemo(
    () => /\b(matematika|mtk)\b/i.test(currentExam?.mapel || ''),
    [currentExam]
  );

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const totalAnswered = countAnswered(answers, questions);
  const logoSrc = resolveLogoUrl(bootstrap.settings.logoUrl);

  return (
    <div
      className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 select-none"
      onContextMenu={stage === 'exam' ? (e) => e.preventDefault() : undefined}
      onCopy={stage === 'exam' ? (e) => e.preventDefault() : undefined}
      onCut={stage === 'exam' ? (e) => e.preventDefault() : undefined}
    >
      {/* Top Bar (Strict 3-zone contract) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-6 border-b border-emerald-800/20 bg-emerald-800 px-5 py-3 text-white shadow-sm">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <img
            src={logoSrc}
            alt={bootstrap.settings.namaSekolah}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.src = DEFAULT_LOGO;
            }}
            className="h-9 w-9 shrink-0 rounded-full bg-white object-contain p-0.5"
          />
          <span className="font-semibold tracking-tight text-white">
            {bootstrap.settings.namaSekolah}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-4 text-sm text-emerald-100 whitespace-nowrap shrink-0">
          {stage === 'exam' && currentExam ? (
            <>
              <span className="font-medium text-white">{nama}</span>
              <span aria-hidden="true">·</span>
              <span>Kelas {kelas}</span>
              <span aria-hidden="true">·</span>
              <span>{currentExam.mapel}</span>
            </>
          ) : (
            <>
              <span>{bootstrap.settings.namaUjianAktif}</span>
              <span aria-hidden="true">·</span>
              <span>TA {bootstrap.settings.tahunAjaran}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {stage === 'exam' ? (
            <>
              <div className="flex items-center gap-2 rounded-lg bg-emerald-950/50 px-3 py-1.5 text-sm font-semibold tabular-nums font-mono-num whitespace-nowrap shrink-0">
                <Clock className="h-4 w-4 text-emerald-300" />
                <span>{formatTimer(secondsLeft)}</span>
              </div>
              {isMathExam && (
                <button
                  type="button"
                  onClick={() => setShowScratchpad((v) => !v)}
                  className={`flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    showScratchpad
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-emerald-700 text-white hover:bg-emerald-600'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>Oretan</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNavGrid((v) => !v)}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-emerald-900 whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-50"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Daftar Soal</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              aria-label="Informasi Aplikasi & Portal Admin"
              title="Informasi Aplikasi"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
            >
              <Info className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative flex flex-1 flex-col">
        {stage !== 'exam' && (
          <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
            <img
              src={BACKDROP_IMG}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-20 blur-[2px]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-slate-50/80 via-slate-50/75 to-slate-100/90" />
          </div>
        )}

        {/* STAGE 1: BRIEFING */}
        {stage === 'briefing' && (
          <div className="relative z-10 flex flex-1 items-center justify-center p-4 sm:p-8">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white/95 p-6 sm:p-8 shadow-lg backdrop-blur">
              <div className="mb-6 flex flex-col items-center text-center">
                <img
                  src={logoSrc}
                  alt={bootstrap.settings.namaSekolah}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_LOGO;
                  }}
                  className="mb-4 h-20 w-20 object-contain"
                />
                <p className="text-xs font-semibold tracking-wide text-emerald-700">
                  {bootstrap.settings.namaSekolah} · TA {bootstrap.settings.tahunAjaran}
                </p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900" style={{ textWrap: 'balance' }}>
                  {bootstrap.settings.namaUjianAktif}
                </h1>
                <p className="mt-2 text-sm text-slate-600">
                  Fokus pada soal, tetap tenang, dan kerjakan dengan jujur.
                </p>
              </div>

              <div className="mb-6 space-y-3 border-y border-slate-100 py-5 text-sm text-slate-700">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Pastikan identitas, kelas, dan token ujian dari pengawas sudah sesuai.</span>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Penulisan Nama Lengkap harus sesuai dengan Kartu Peserta Ujian.</span>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    Selama mengerjakan soal, ujian berjalan wajib dalam mode <b>Layar Penuh (Full Screen)</b>; klik kanan, salin teks, dan pintasan keyboard dinonaktifkan.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    Keluar layar penuh, pindah tab, atau meninggalkan halaman soal melebihi <b>10 detik</b> dicatat sebagai pelanggaran dan dilaporkan ke Pengawas (maksimal{' '}
                    <span className="font-semibold tabular-nums">{bootstrap.settings.maxPelanggaran}x</span>, selebihnya ujian otomatis dikumpulkan).
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  enterFullscreen();
                  setStage('login');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                <Expand className="h-4 w-4" />
                <span>Siap Memulai Ujian</span>
              </button>
            </div>
          </div>
        )}

        {/* STAGE 2: STUDENT LOGIN */}
        {stage === 'login' && (
          <div className="relative z-10 flex flex-1 items-center justify-center p-4 sm:p-8">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white/95 p-6 sm:p-8 shadow-lg backdrop-blur">
              <div className="mb-6 flex flex-col items-center text-center">
                <img
                  src={logoSrc}
                  alt={bootstrap.settings.namaSekolah}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_LOGO;
                  }}
                  className="mb-3 h-16 w-16 object-contain"
                />
                <h2 className="text-xl font-bold text-slate-900">Login Peserta Ujian</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {bootstrap.settings.namaSekolah} · TA {bootstrap.settings.tahunAjaran}
                </p>
              </div>

              <form onSubmit={handleStartExam} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Masukkan nama sesuai kartu ujian"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Kelas
                  </label>
                  <select
                    required
                    value={kelas}
                    onChange={(e) => handleKelasChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  >
                    <option value="">-- Pilih Kelas --</option>
                    {bootstrap.classes.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Mata Pelajaran / Ujian Aktif
                  </label>
                  <select
                    required
                    value={selectedExamId}
                    onChange={(e) => setSelectedExamId(e.target.value)}
                    disabled={!kelas || loadingExams}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-100"
                  >
                    <option value="">
                      {!kelas
                        ? '-- Pilih kelas terlebih dahulu --'
                        : loadingExams
                        ? 'Memuat daftar ujian...'
                        : activeExams.length === 0
                        ? 'Belum ada ujian aktif untuk kelas ini'
                        : '-- Pilih Mata Pelajaran --'}
                    </option>
                    {activeExams.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nama} — {u.mapel} ({u.durasi} menit)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Token Ujian
                  </label>
                  <input
                    type="text"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                    placeholder="Masukkan Token"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono-num text-sm uppercase tracking-wider text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setStage('briefing')}
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Kembali
                  </button>
                  <button
                    type="submit"
                    disabled={startingExam}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>{startingExam ? 'Menyiapkan...' : 'Mulai Mengerjakan'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* STAGE 3: ACTIVE EXAM WORKSPACE */}
        {stage === 'exam' && activeQuestion && (
          <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4 sm:p-6">
            {/* Collapsible Question Grid */}
            {showNavGrid && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-sm font-semibold text-slate-800">
                    Navigasi Nomor Soal ({totalAnswered}/{questions.length} terjawab)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Selesai Ujian</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {questions.map((q, idx) => {
                    const ans = answers[String(q.id)];
                    const isAnswered = Array.isArray(ans)
                      ? ans.length > 0
                      : typeof ans === 'object' && ans !== null
                      ? Object.values(ans).some((v) => String(v || '').trim() !== '')
                      : String(ans || '').trim() !== '';
                    const isRagu = raguMap[idx];
                    const isCurrent = idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setCurrentIndex(idx);
                          setShowNavGrid(false);
                        }}
                        className={`h-9 w-9 rounded-lg text-xs font-bold tabular-nums font-mono-num transition-colors ${
                          isRagu
                            ? 'bg-amber-400 text-slate-950'
                            : isAnswered
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        } ${isCurrent ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main Question Card */}
            <div className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <span className="font-bold text-slate-900 tabular-nums">
                    Soal No {currentIndex + 1} dari {questions.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeQuestion.tipe === 'PG'
                      ? 'Pilihan Ganda'
                      : activeQuestion.tipe === 'PG_Komplek'
                      ? 'Pilihan Ganda Kompleks'
                      : activeQuestion.tipe === 'BS'
                      ? 'Benar / Salah'
                      : 'Uraian Singkat'}
                  </span>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    raguMap[currentIndex] ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {raguMap[currentIndex] ? 'Ditandai Ragu-ragu' : 'Status: Normal'}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto pr-1">
                <div className="max-w-3xl text-base leading-relaxed text-slate-800">
                  <MathContent content={activeQuestion.pertanyaan} />
                </div>

                {/* Options Renderer */}
                <div className="mt-6 max-w-3xl space-y-2.5">
                  {activeQuestion.tipe === 'PG' &&
                    (['A', 'B', 'C', 'D'] as const).map((opt) => {
                      const val = activeQuestion[`opsi${opt}`];
                      if (!String(val || '').trim()) return null;
                      const checked = answers[String(activeQuestion.id)] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [String(activeQuestion.id)]: opt }))
                          }
                          className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                            checked
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                              checked
                                ? 'bg-emerald-700 text-white'
                                : 'border border-slate-300 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {opt}
                          </span>
                          <MathContent content={val} className="flex-1 text-sm sm:text-base" />
                        </button>
                      );
                    })}

                  {activeQuestion.tipe === 'PG_Komplek' &&
                    (['A', 'B', 'C', 'D'] as const).map((opt) => {
                      const val = activeQuestion[`opsi${opt}`];
                      if (!String(val || '').trim()) return null;
                      const selectedArr = Array.isArray(answers[String(activeQuestion.id)])
                        ? (answers[String(activeQuestion.id)] as string[])
                        : [];
                      const checked = selectedArr.includes(opt);
                      const toggleOpt = () => {
                        const next = checked
                          ? selectedArr.filter((x) => x !== opt)
                          : [...selectedArr, opt];
                        setAnswers((prev) => ({ ...prev, [String(activeQuestion.id)]: next }));
                      };
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={toggleOpt}
                          className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                            checked
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            readOnly
                            className="mt-1 h-4 w-4 shrink-0 accent-emerald-700"
                          />
                          <span className="mt-0.5 font-bold text-sm">{opt}.</span>
                          <MathContent content={val} className="flex-1 text-sm sm:text-base" />
                        </button>
                      );
                    })}

                  {activeQuestion.tipe === 'BS' && (() => {
                    const rows = [
                      activeQuestion.opsiA,
                      activeQuestion.opsiB,
                      activeQuestion.opsiC,
                      activeQuestion.opsiD,
                    ]
                      .map((v) => String(v || '').split('|')[0] || '')
                      .filter((txt) => txt.trim() !== '');
                    const currentObj =
                      typeof answers[String(activeQuestion.id)] === 'object' &&
                      !Array.isArray(answers[String(activeQuestion.id)])
                        ? (answers[String(activeQuestion.id)] as Record<string, string>)
                        : {};
                    return (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                            <tr>
                              <th className="w-12 px-3 py-2.5 text-center">No</th>
                              <th className="px-3 py-2.5">Pernyataan</th>
                              <th className="w-40 px-3 py-2.5 text-center">Pilihan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {rows.map((text, rIdx) => {
                              const key = `row_${rIdx}`;
                              const chosen = currentObj[key] || '';
                              const pick = (choice: 'B' | 'S') => {
                                setAnswers((prev) => ({
                                  ...prev,
                                  [String(activeQuestion.id)]: { ...currentObj, [key]: choice },
                                }));
                              };
                              return (
                                <tr key={key}>
                                  <td className="px-3 py-3 text-center font-semibold tabular-nums">
                                    {rIdx + 1}
                                  </td>
                                  <td className="px-3 py-3">
                                    <MathContent content={text} />
                                  </td>
                                  <td className="px-3 py-3">
                                    <div className="flex justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => pick('B')}
                                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                          chosen === 'B'
                                            ? 'bg-emerald-700 text-white'
                                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        Benar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => pick('S')}
                                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                          chosen === 'S'
                                            ? 'bg-red-600 text-white'
                                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        Salah
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}

                  {activeQuestion.tipe === 'Uraian Singkat' && (
                    <textarea
                      rows={4}
                      value={String(answers[String(activeQuestion.id)] || '')}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [String(activeQuestion.id)]: e.target.value,
                        }))
                      }
                      placeholder="Ketik jawaban singkat Anda di sini..."
                      className="w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Navigation Controls */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Sebelumnya</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setRaguMap((prev) => ({ ...prev, [currentIndex]: !prev[currentIndex] }))
                }
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
                  raguMap[currentIndex]
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                }`}
              >
                <span>{raguMap[currentIndex] ? 'Hapus Ragu' : 'Ragu-ragu'}</span>
              </button>

              {currentIndex === questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(true)}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
                >
                  <Flag className="h-4 w-4" />
                  <span>Selesai Ujian</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
                >
                  <span>Selanjutnya</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* STAGE 4: RESULT */}
        {stage === 'result' && (
          <div className="relative z-10 flex flex-1 items-center justify-center p-4 sm:p-8">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white/95 p-6 sm:p-8 text-center shadow-lg backdrop-blur">
              <img
                src={logoSrc}
                alt={bootstrap.settings.namaSekolah}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_LOGO;
                }}
                className="mx-auto mb-4 h-16 w-16 object-contain"
              />
              <h2 className="text-xl font-bold text-emerald-800">Ujian Selesai!</h2>
              <p className="mt-1 text-xs font-medium text-emerald-700">
                Jawaban telah tersimpan aman di server.
              </p>

              {forcedNotice && (
                <div className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 border border-amber-200">
                  {forcedNotice}
                </div>
              )}

              <div className="my-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                {resultData?.tampilkanSkorSiswa === 'TIDAK' ? (
                  <p className="text-sm font-semibold text-emerald-900">
                    Terima kasih, jawaban Anda sudah tercatat pada sistem asesmen.
                  </p>
                ) : (
                  <div>
                    <p className="text-xs font-medium text-emerald-700">Hasil Pengerjaan</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-950 tabular-nums">
                      {resultData?.jumlahBenar ?? 0} dari {resultData?.totalSoal ?? 0} soal
                    </p>
                    <p className="mt-1 text-xs text-emerald-800 tabular-nums">
                      Nilai Akhir: <span className="font-bold">{resultData?.nilai ?? 0}</span>
                    </p>
                  </div>
                )}
                <p className="mt-3 rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-600">
                  "Nilai sekolahmu bisa saja diukur dengan angka, tetapi kualitas dirimu diukur dari seberapa besar rasa ingin tahu, kegigihan, dan kebaikan hatimu."
                </p>
              </div>

              <button
                type="button"
                onClick={resetToBriefing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar ke Halaman Utama</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer (hidden during exam) */}
        {stage !== 'exam' && (
          <footer className="relative z-10 py-3 text-center text-xs font-medium text-slate-600">
            {bootstrap.settings.footerText}
          </footer>
        )}
      </main>

      {/* Scratchpad Overlay */}
      <ScratchpadCanvas visible={stage === 'exam' && showScratchpad} questionIndex={currentIndex} />

      {/* Violation Modal (Kartu Pelanggaran Anti-Curang) */}
      {showViolationModal && stage === 'exam' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-red-200 bg-white shadow-2xl">
            <div className="bg-red-700 px-5 py-4 text-center text-white">
              <ShieldAlert className="mx-auto mb-1.5 h-10 w-10 text-amber-300" />
              <h3 className="text-base font-bold tracking-tight">
                PERINGATAN KEAMANAN UJIAN (ANTI-CURANG)
              </h3>
              <p className="mt-0.5 text-xs text-red-100 tabular-nums">
                Status Pelanggaran: {violations} dari maksimal {bootstrap.settings.maxPelanggaran}x
              </p>
            </div>

            <div className="p-6 text-center">
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                {violationReason}
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Kembalikan ujian ke mode <b>Layar Penuh (Full Screen)</b> sebelum hitungan berakhir, atau sistem akan mencatat{' '}
                <b>Pelanggaran ke-{violations + 1}</b> dan melaporkannya ke Pengawas.
              </p>

              <div className="my-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
                Batas waktu kembali:{' '}
                <span className="font-mono-num text-xl font-extrabold text-red-600 tabular-nums">
                  {violationCountdown}
                </span>{' '}
                detik
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowViolationModal(false);
                  enterFullscreen();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                <Expand className="h-4 w-4" />
                <span>Kembali ke Layar Penuh &amp; Lanjutkan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Developer Info & Portal Admin Pop-up Card */}
      {showInfoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowInfoModal(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-emerald-800 px-6 py-5 text-center text-white">
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                aria-label="Tutup"
                className="absolute right-3 top-3 rounded-lg p-1 text-emerald-200 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={logoSrc}
                alt={bootstrap.settings.namaSekolah}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_LOGO;
                }}
                className="mx-auto mb-2.5 h-16 w-16 rounded-full bg-white object-contain p-1 shadow-xs"
              />
              <h3 className="text-base font-bold tracking-tight">
                {bootstrap.settings.namaSekolah}
              </h3>
              <p className="mt-0.5 text-xs text-emerald-100">
                Portal Ujian Berbasis Komputer · TA {bootstrap.settings.tahunAjaran}
              </p>
            </div>

            <div className="p-6 text-center space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-1.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <UserCheck className="h-4 w-4" />
                  <span>Pengembang Aplikasi</span>
                </div>
                <p className="text-sm font-bold text-slate-900">Ahamad Baidawi, S.Pd.</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Guru Informatika SMP AL FALAH
                </p>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInfoModal(false);
                    onOpenAdmin();
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Portal Admin</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Submit Modal */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowConfirmModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={logoSrc}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.src = DEFAULT_LOGO;
              }}
              className="mx-auto mb-3 h-14 w-14 object-contain"
            />
            <p className="text-sm font-semibold text-slate-800">
              Apakah Anda yakin ingin mengakhiri ujian dan mengumpulkan seluruh jawaban sekarang?
            </p>
            <div className="my-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-sky-50 p-3">
                <span className="block text-xl font-bold text-sky-700 tabular-nums">
                  {questions.length}
                </span>
                <span className="text-xs font-medium text-sky-900">Total Soal</span>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3">
                <span className="block text-xl font-bold text-emerald-700 tabular-nums">
                  {totalAnswered}
                </span>
                <span className="text-xs font-medium text-emerald-900">Dijawab</span>
              </div>
              <div className="rounded-xl bg-red-50 p-3">
                <span className="block text-xl font-bold text-red-700 tabular-nums">
                  {Math.max(0, questions.length - totalAnswered)}
                </span>
                <span className="text-xs font-medium text-red-900">Belum</span>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitExamNow()}
                className="flex-1 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {submitting ? 'Mengirim...' : 'OK, Siap!'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
