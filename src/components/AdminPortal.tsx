import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bot,
  Database,
  Eye,
  EyeOff,
  FileText,
  FolderTree,
  Gauge,
  Lock,
  LogOut,
  Menu,
  Monitor,
  PenSquare,
  Printer,
  ShieldCheck,
  Sliders,
  User,
  X,
} from 'lucide-react';
import type {
  DashboardSummary,
  ExamResult,
  ExamSchedule,
  MasterGuru,
  MasterKelas,
  MasterMapel,
  MasterSiswa,
  MonitoringSession,
  Question,
  SchoolSettings,
} from '../types.ts';
import { ApiError, apiJson, getWebSocketUrl } from '../utils/api.ts';
import defaultLogoAsset from '../assets/images/school_emblem_logo_1796399694258.jpg';
import { DashboardView, ExamsView, MonitoringView, type AdminTabKey } from './admin/AdminDashboard.tsx';
import { DataMasterView, PengaturanView } from './admin/AdminMasterAndSettings.tsx';
import { BankSoalView, GenAiView, InputSoalView } from './admin/AdminQuestions.tsx';
import { PusatCetakView, RekapNilaiView } from './admin/AdminReportsAndPrint.tsx';

interface AdminPortalProps {
  onBackToStudent: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

const DEFAULT_LOGO = defaultLogoAsset;

function resolveLogoUrl(url?: string): string {
  if (!url || url.startsWith('/src/assets/images/school_emblem_logo')) {
    return DEFAULT_LOGO;
  }
  return url;
}

const INITIAL_SETTINGS: SchoolSettings = {
  logoUrl: DEFAULT_LOGO,
  kopSuratMode: 'teks',
  kopSuratUrl: '',
  namaYayasan: 'YAYASAN PENDIDIKAN ISLAM AL FALAH',
  namaSekolah: 'SMP AL FALAH',
  subJudulSekolah: 'KARANGHARJO - SILO - JEMBER',
  alamatSekolah: 'Jl. Pondok Pesantren, Karangharjo, Kec. Silo, Kab. Jember',
  kontakSekolah: 'Email: smpal.falah.silo@gmail.com',
  npsn: '-',
  akreditasi: 'TERAKREDITASI B',
  kotaSurat: 'Jember',
  kepalaSekolah: '........................',
  nipKepalaSekolah: '-',
  proktor: 'OPS SMPA',
  nipProktor: '-',
  namaUjianAktif: 'ASESMEN SUMATIF AKHIR SEMESTER (ASAS) - GANJIL',
  tahunAjaran: '2026/2027',
  teksMarquee: 'Selamat datang di Portal Admin SMP AL FALAH.',
  footerText: '@2026-SMP AL FALAH - Silo | by : OPS SMPA',
  tampilkanSkorSiswa: 'YA',
  maxPelanggaran: 3,
};

export function AdminPortal({ onBackToStudent, notify, confirmAction }: AdminPortalProps) {
  // Auth state (Bearer token kept strictly in React memory)
  const [token, setToken] = useState<string | null>(null);
  const [authConfigured, setAuthConfigured] = useState<boolean | null>(null);
  const [defaultUser, setDefaultUser] = useState('OPSSMPA');
  const [loginUser, setLoginUser] = useState('OPSSMPA');
  const [loginPass, setLoginPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Navigation & UI
  const [activeTab, setActiveTab] = useState<AdminTabKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingDash, setLoadingDash] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  // Data state
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [settings, setSettings] = useState<SchoolSettings>(INITIAL_SETTINGS);
  const [exams, setExams] = useState<ExamSchedule[]>([]);
  const [monitoring, setMonitoring] = useState<MonitoringSession[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [mapelList, setMapelList] = useState<MasterMapel[]>([]);
  const [guruList, setGuruList] = useState<MasterGuru[]>([]);
  const [siswaList, setSiswaList] = useState<MasterSiswa[]>([]);
  const [kelasList, setKelasList] = useState<MasterKelas[]>([]);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    apiJson<{
      configured: boolean;
      defaultUsername: string;
      logoUrl?: string;
      namaSekolah?: string;
      subJudulSekolah?: string;
    }>('/api/admin/auth-status')
      .then((res) => {
        setAuthConfigured(res.configured);
        setDefaultUser(res.defaultUsername || 'OPSSMPA');
        setLoginUser(res.defaultUsername || 'OPSSMPA');
        setAuthError('');
        setSettings((prev) => ({
          ...prev,
          logoUrl: resolveLogoUrl(res.logoUrl),
          namaSekolah: res.namaSekolah || prev.namaSekolah,
          subJudulSekolah: res.subJudulSekolah || prev.subJudulSekolah,
        }));
      })
      .catch((err) => {
        setAuthConfigured(true);
        const msg =
          err instanceof Error
            ? err.message
            : 'Tidak dapat terhubung ke server API.';
        setAuthError(msg);
      });
  }, []);

  const loadAllAdminData = useCallback(
    async (authToken: string) => {
      setLoadingDash(true);
      try {
        const [dashRes, examsRes, monRes, qRes, resRes, masterRes] = await Promise.all([
          apiJson<{ summary: DashboardSummary; settings: SchoolSettings }>('/api/admin/dashboard', {
            token: authToken,
          }),
          apiJson<{ exams: ExamSchedule[] }>('/api/admin/exams', { token: authToken }),
          apiJson<{ sessions: MonitoringSession[] }>('/api/admin/monitoring', { token: authToken }),
          apiJson<{ questions: Question[] }>('/api/admin/questions', { token: authToken }),
          apiJson<{ results: ExamResult[] }>('/api/admin/results', { token: authToken }),
          apiJson<{
            mapel: MasterMapel[];
            guru: MasterGuru[];
            siswa: MasterSiswa[];
            kelas: MasterKelas[];
          }>('/api/admin/master', { token: authToken }),
        ]);
        setSummary(dashRes.summary);
        setSettings(dashRes.settings);
        setExams(examsRes.exams);
        setMonitoring(monRes.sessions);
        setQuestions(qRes.questions);
        setResults(resRes.results);
        setMapelList(masterRes.mapel);
        setGuruList(masterRes.guru);
        setSiswaList(masterRes.siswa);
        setKelasList(masterRes.kelas);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal memuat data admin.', 'error');
      } finally {
        setLoadingDash(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (!token) return;
    loadAllAdminData(token);
  }, [token, loadAllAdminData]);

  // Real-time WebSocket subscription for Admin monitoring (with clean fallback to HTTP polling on serverless hosts)
  useEffect(() => {
    if (!token) return;
    let closedByLogout = false;
    let reconnectTimer: number | null = null;
    let failCount = 0;

    const connect = () => {
      if (closedByLogout || failCount >= 2) return;
      let opened = false;
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        opened = true;
        failCount = 0;
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'admin:subscribe', token }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            sessions?: MonitoringSession[];
          };
          if (msg.type === 'monitoring:sync' && Array.isArray(msg.sessions)) {
            setMonitoring(msg.sessions);
            const online = msg.sessions.filter(
              (x) => x.status === 'SEDANG UJIAN' && x.idleSeconds <= 180
            ).length;
            setSummary((prev) => (prev ? { ...prev, siswaOnline: online } : prev));
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!opened) failCount++;
        if (!closedByLogout && failCount < 2) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      closedByLogout = true;
      setWsConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [token]);

  // HTTP polling fallback when WebSocket is unavailable (e.g. Vercel Serverless)
  useEffect(() => {
    if (!token || wsConnected) return;
    if (activeTab !== 'monitoring' && activeTab !== 'dashboard') return;
    const poll = window.setInterval(() => {
      apiJson<{ sessions: MonitoringSession[] }>('/api/admin/monitoring', { token })
        .then((r) => {
          setMonitoring(r.sessions);
          const online = r.sessions.filter(
            (x) => x.status === 'SEDANG UJIAN' && x.idleSeconds <= 180
          ).length;
          setSummary((prev) => (prev ? { ...prev, siswaOnline: online } : prev));
        })
        .catch(() => {});
    }, 8000);
    return () => clearInterval(poll);
  }, [token, wsConnected, activeTab]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const endpoint = authConfigured ? '/api/admin/login' : '/api/admin/claim';
      const res = await apiJson<{ ok: boolean; token: string; username: string }>(endpoint, {
        method: 'POST',
        body: { username: loginUser.trim(), password: loginPass.trim() },
      });
      setToken(res.token);
      setAuthConfigured(true);
      setLoginPass('');
      notify(`Selamat datang di Portal Admin, ${res.username}.`, 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setAuthConfigured(false);
      }
      setAuthError(err instanceof Error ? err.message : 'Autentikasi gagal.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = () => {
    wsRef.current?.close();
    wsRef.current = null;
    setToken(null);
    setLoginPass('');
    setActiveTab('dashboard');
  };

  // Unauthenticated Screen (Login or First-Run Claim)
  if (!token) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-slate-100 p-4">
        <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="bg-emerald-800 px-6 py-7 text-center text-white">
            <img
              src={resolveLogoUrl(settings.logoUrl)}
              alt="Logo Sekolah"
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.src = DEFAULT_LOGO;
              }}
              className="mx-auto mb-3 h-16 w-16 rounded-full bg-white object-contain p-1"
            />
            <h1 className="text-lg font-bold tracking-wide">
              {authConfigured === false ? 'SETUP ADMIN PERTAMA KALI' : 'PORTAL ADMIN'}
            </h1>
            <p className="mt-0.5 text-xs text-emerald-100">{settings.namaSekolah}</p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4 p-6">
            {authConfigured === false && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                Belum ada password admin yang dikonfigurasi. Buat akun admin utama Anda sekarang
                untuk mengamankan portal ini.
              </div>
            )}

            {authError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {authError}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Username</label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  required
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  placeholder={defaultUser}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {authConfigured === false ? 'Buat Password Baru (min. 6 karakter)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  required
                  type={showPass ? 'text' : 'password'}
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-10 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSubmitting || authConfigured === null}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {authSubmitting
                  ? 'Memproses...'
                  : authConfigured === false
                  ? 'Simpan & Masuk sebagai Admin'
                  : 'Masuk Portal Admin'}
              </span>
            </button>

            <button
              type="button"
              onClick={onBackToStudent}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Portal Ujian Siswa</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navGroups: Array<{
    group?: string;
    items: Array<{ key: AdminTabKey; label: string; icon: React.ComponentType<{ className?: string }> }>;
  }> = [
    {
      items: [{ key: 'dashboard', label: 'Dashboard', icon: Gauge }],
    },
    {
      group: 'Ujian & Pengawasan',
      items: [
        { key: 'ujian', label: 'Manajemen Ujian', icon: FileText },
        { key: 'monitoring', label: 'Monitoring Siswa', icon: Monitor },
      ],
    },
    {
      group: 'Bank Soal',
      items: [
        { key: 'inputsoal', label: 'Input Soal Manual', icon: PenSquare },
        { key: 'genai', label: 'Generator Soal AI', icon: Bot },
        { key: 'banksoal', label: 'Bank Soal', icon: Database },
      ],
    },
    {
      group: 'Administrasi & Cetak',
      items: [
        { key: 'rekap', label: 'Rekap Nilai', icon: BarChart3 },
        { key: 'cetak', label: 'Pusat Cetak', icon: Printer },
        { key: 'master', label: 'Data Master', icon: FolderTree },
      ],
    },
    {
      group: 'Sistem',
      items: [{ key: 'pengaturan', label: 'Pengaturan', icon: Sliders }],
    },
  ];

  const selectTab = (key: AdminTabKey) => {
    setActiveTab(key);
    setMobileMenuOpen(false);
    if (key !== 'inputsoal') setEditingQuestion(null);
  };

  const refreshExams = () =>
    apiJson<{ exams: ExamSchedule[] }>('/api/admin/exams', { token }).then((r) => setExams(r.exams));
  const refreshMonitoring = () =>
    apiJson<{ sessions: MonitoringSession[] }>('/api/admin/monitoring', { token }).then((r) =>
      setMonitoring(r.sessions)
    );
  const refreshQuestions = () =>
    apiJson<{ questions: Question[] }>('/api/admin/questions', { token }).then((r) =>
      setQuestions(r.questions)
    );
  const refreshResults = () =>
    apiJson<{ results: ExamResult[] }>('/api/admin/results', { token }).then((r) =>
      setResults(r.results)
    );
  const refreshMaster = () =>
    apiJson<{
      mapel: MasterMapel[];
      guru: MasterGuru[];
      siswa: MasterSiswa[];
      kelas: MasterKelas[];
    }>('/api/admin/master', { token }).then((r) => {
      setMapelList(r.mapel);
      setGuruList(r.guru);
      setSiswaList(r.siswa);
      setKelasList(r.kelas);
    });

  return (
    <div className="flex min-h-dvh bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col bg-emerald-800 text-white lg:flex">
        <div className="flex flex-col items-center border-b border-emerald-700/70 px-4 py-5 text-center">
          <img
            src={resolveLogoUrl(settings.logoUrl)}
            alt={settings.namaSekolah}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.src = DEFAULT_LOGO;
            }}
            className="mb-2.5 h-16 w-16 rounded-full bg-white object-contain p-1"
          />
          <div className="text-sm font-bold tracking-tight">{settings.namaSekolah}</div>
          <div className="mt-0.5 text-[11px] text-emerald-200">{settings.subJudulSekolah}</div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {navGroups.map((grp, gi) => (
            <div key={gi}>
              {grp.group && (
                <div className="mb-1.5 px-3 text-[11px] font-semibold tracking-wide text-emerald-200/80">
                  {grp.group}
                </div>
              )}
              <div className="space-y-1">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => selectTab(item.key)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-950/60 font-semibold text-white'
                          : 'text-emerald-100 hover:bg-emerald-700/60 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-emerald-700/70 p-3 space-y-1.5">
          <button
            type="button"
            onClick={onBackToStudent}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Buka Portal Siswa</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src={resolveLogoUrl(settings.logoUrl)}
              alt=""
              className="h-8 w-8 rounded-full object-contain"
            />
            <span className="text-sm font-bold text-slate-900">Admin · {settings.namaSekolah}</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg border border-slate-200 p-2 text-slate-700"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="no-print border-b border-slate-200 bg-emerald-800 p-3 text-white lg:hidden">
            <div className="grid grid-cols-2 gap-1.5">
              {navGroups.flatMap((g) => g.items).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTab(item.key)}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                      activeTab === item.key ? 'bg-emerald-950 text-white' : 'text-emerald-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={onBackToStudent}
                className="flex-1 rounded-lg bg-white/15 py-2 text-xs font-semibold"
              >
                Portal Siswa
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 rounded-lg bg-red-600 py-2 text-xs font-semibold"
              >
                Logout
              </button>
            </div>
          </div>
        )}

        {/* Workspace Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            {activeTab === 'dashboard' && (
              <DashboardView
                summary={summary}
                settings={settings}
                loading={loadingDash}
                onRefresh={() => loadAllAdminData(token)}
                onNavigate={selectTab}
              />
            )}

            {activeTab === 'ujian' && (
              <ExamsView
                exams={exams}
                mapelList={mapelList}
                kelasList={kelasList}
                token={token}
                onRefresh={() => {
                  refreshExams();
                  loadAllAdminData(token);
                }}
                notify={notify}
                confirmAction={confirmAction}
              />
            )}

            {activeTab === 'monitoring' && (
              <MonitoringView
                sessions={monitoring}
                wsConnected={wsConnected}
                mapelList={mapelList}
                kelasList={kelasList}
                token={token}
                onRefresh={refreshMonitoring}
                notify={notify}
                confirmAction={confirmAction}
              />
            )}

            {activeTab === 'inputsoal' && (
              <InputSoalView
                mapelList={mapelList}
                editingQuestion={editingQuestion}
                token={token}
                onSaved={() => {
                  refreshQuestions();
                  selectTab('banksoal');
                }}
                onCancelEdit={() => setEditingQuestion(null)}
                notify={notify}
              />
            )}

            {activeTab === 'genai' && (
              <GenAiView
                mapelList={mapelList}
                token={token}
                onSavedBatch={() => {
                  refreshQuestions();
                  selectTab('banksoal');
                }}
                notify={notify}
                confirmAction={confirmAction}
              />
            )}

            {activeTab === 'banksoal' && (
              <BankSoalView
                questions={questions}
                mapelList={mapelList}
                token={token}
                onEditQuestion={(q) => {
                  setEditingQuestion(q);
                  setActiveTab('inputsoal');
                }}
                onRefresh={refreshQuestions}
                notify={notify}
                confirmAction={confirmAction}
              />
            )}

            {activeTab === 'rekap' && (
              <RekapNilaiView
                results={results}
                mapelList={mapelList}
                kelasList={kelasList}
                settings={settings}
                token={token}
                onRefresh={refreshResults}
                notify={notify}
                confirmAction={confirmAction}
              />
            )}

            {activeTab === 'cetak' && (
              <PusatCetakView
                settings={settings}
                siswaList={siswaList}
                guruList={guruList}
                kelasList={kelasList}
                mapelList={mapelList}
                exams={exams}
                monitoring={monitoring}
              />
            )}

            {activeTab === 'master' && (
              <DataMasterView
                mapelList={mapelList}
                guruList={guruList}
                siswaList={siswaList}
                kelasList={kelasList}
                token={token}
                onRefresh={refreshMaster}
                notify={notify}
                confirmAction={confirmAction}
              />
            )}

            {activeTab === 'pengaturan' && (
              <PengaturanView
                settings={settings}
                token={token}
                onSaved={(saved) => setSettings(saved)}
                notify={notify}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
