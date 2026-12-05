import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Database,
  FileCheck2,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  DashboardSummary,
  ExamSchedule,
  MasterKelas,
  MasterMapel,
  MonitoringSession,
  SchoolSettings,
} from '../../types.ts';
import { apiJson } from '../../utils/api.ts';

export type AdminTabKey =
  | 'dashboard'
  | 'ujian'
  | 'monitoring'
  | 'inputsoal'
  | 'genai'
  | 'banksoal'
  | 'rekap'
  | 'cetak'
  | 'master'
  | 'pengaturan';

interface DashboardViewProps {
  summary: DashboardSummary | null;
  settings: SchoolSettings;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (tab: AdminTabKey) => void;
}

export function DashboardView({
  summary,
  settings,
  loading,
  onRefresh,
  onNavigate,
}: DashboardViewProps) {
  const now = new Date();
  const h = now.getHours();
  const greeting =
    h < 11 ? 'Selamat Pagi' : h < 15 ? 'Selamat Siang' : h < 18 ? 'Selamat Sore' : 'Selamat Malam';
  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-700 p-6 sm:p-8 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-200">
              Portal Admin · {settings.namaSekolah}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">
              {greeting}, Admin!
            </h1>
            <p className="mt-1 text-sm text-emerald-100">{dateLabel}</p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Perbarui Ringkasan</span>
          </button>
        </div>

        <div className="mt-5 border-t border-white/15 pt-3 text-xs sm:text-sm text-emerald-50/90">
          {settings.teksMarquee}
        </div>
      </div>

      {/* Section Title */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">{settings.namaUjianAktif}</h2>
          <p className="text-xs text-slate-500">Tahun Ajaran {settings.tahunAjaran}</p>
        </div>
      </div>

      {/* Primary 3 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('ujian')}
          className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-emerald-300 hover:shadow-md"
        >
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <span className="text-sm font-semibold text-slate-600">Manajemen Ujian</span>
          <span className="mt-1 text-3xl font-bold text-slate-900 tabular-nums font-mono-num">
            {summary?.totalUjian ?? '—'}
          </span>
          <span className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary?.ujianAktif ?? 0} ujian aktif · {summary?.ujianNonaktif ?? 0} nonaktif
          </span>
          <span className="mt-4 flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:translate-x-0.5 transition-transform">
            <span>Kelola jadwal &amp; token</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('banksoal')}
          className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-emerald-300 hover:shadow-md"
        >
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
            <Database className="h-5 w-5" />
          </div>
          <span className="text-sm font-semibold text-slate-600">Bank Soal</span>
          <span className="mt-1 text-3xl font-bold text-slate-900 tabular-nums font-mono-num">
            {summary?.totalSoal ?? '—'}
          </span>
          <span className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary?.totalMapelSoal ?? 0} mata pelajaran terisi
          </span>
          <span className="mt-4 flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:translate-x-0.5 transition-transform">
            <span>Kelola kumpulan soal</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rekap')}
          className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 text-left transition-all hover:border-emerald-300 hover:shadow-md"
        >
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <Activity className="h-5 w-5" />
          </div>
          <span className="text-sm font-semibold text-slate-600">Rekap Nilai</span>
          <span className="mt-1 text-3xl font-bold text-slate-900 tabular-nums font-mono-num">
            {summary?.totalNilai ?? '—'}
          </span>
          <span className="mt-1 text-xs text-slate-500 tabular-nums">
            Rata-rata nilai: {summary?.rataRataNilai ?? 0}
          </span>
          <span className="mt-4 flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:translate-x-0.5 transition-transform">
            <span>Lihat hasil asesmen</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </div>

      {/* Live Activity Strip */}
      <div>
        <h3 className="mb-3 text-sm font-bold text-slate-800">Aktivitas Langsung &amp; Cakupan</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('monitoring')}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-300"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Siswa Sedang Ujian</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums font-mono-num">
                {summary?.siswaOnline ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Klik untuk pantau real-time</p>
            </div>
            <Monitor className="h-6 w-6 text-emerald-600" />
          </button>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Cakupan Jenjang Soal</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums font-mono-num">
                {summary?.totalKelasSoal ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Tingkat kelas memiliki soal</p>
            </div>
            <BookOpen className="h-6 w-6 text-slate-400" />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Peserta Unik Dinilai</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums font-mono-num">
                {summary?.totalPesertaUnik ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Tercatat pada rekap nilai</p>
            </div>
            <Users className="h-6 w-6 text-slate-400" />
          </div>
        </div>
      </div>
    </div>
  );
}

interface ExamsViewProps {
  exams: ExamSchedule[];
  mapelList: MasterMapel[];
  kelasList: MasterKelas[];
  token: string;
  onRefresh: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

export function ExamsView({
  exams,
  mapelList,
  kelasList,
  token,
  onRefresh,
  notify,
  confirmAction,
}: ExamsViewProps) {
  const [editingExamId, setEditingExamId] = useState<number | null>(null);
  const [nama, setNama] = useState('');
  const [mapel, setMapel] = useState('');
  const [kelas, setKelas] = useState('');
  const [durasi, setDurasi] = useState(90);
  const [examToken, setExamToken] = useState('');
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingExamId(null);
    setNama('');
    setMapel('');
    setKelas('');
    setDurasi(90);
    setExamToken('');
  };

  const handleEdit = (ex: ExamSchedule) => {
    setEditingExamId(ex.id);
    setNama(ex.nama);
    setMapel(ex.mapel);
    setKelas(ex.kelas);
    setDurasi(ex.durasi);
    setExamToken(ex.token);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingExamId !== null) {
        await apiJson(`/api/admin/exams/${editingExamId}`, {
          method: 'PUT',
          token,
          body: { nama, mapel, kelas, durasi, token: examToken.toUpperCase() },
        });
        notify('Jadwal ujian berhasil diperbarui.', 'success');
      } else {
        await apiJson('/api/admin/exams', {
          method: 'POST',
          token,
          body: { nama, mapel, kelas, durasi, token: examToken.toUpperCase() },
        });
        notify('Jadwal ujian berhasil disimpan.', 'success');
      }
      resetForm();
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan ujian.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await apiJson(`/api/admin/exams/${id}/toggle`, { method: 'POST', token });
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!(await confirmAction('Hapus jadwal ujian ini?', true))) return;
    try {
      await apiJson(`/api/admin/exams/${id}`, { method: 'DELETE', token });
      if (editingExamId === id) resetForm();
      notify('Jadwal ujian dihapus.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Manajemen Ujian &amp; Aktivasi Kelas</h2>
        <p className="text-xs text-slate-500">
          Buat, edit, aktifkan per kelas, atur durasi, token masuk, atau hapus jadwal ujian.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        {editingExamId !== null && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="font-semibold">Sedang mengedit jadwal ujian terpilih</span>
            <button
              type="button"
              onClick={resetForm}
              className="font-semibold text-amber-800 hover:underline"
            >
              Batalkan Edit
            </button>
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Ujian</label>
            <input
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Asesmen Sumatif Akhir Semester"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
            />
          </div>
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Mata Pelajaran</label>
            <select
              required
              value={mapel}
              onChange={(e) => setMapel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
            >
              <option value="">-- Pilih Mata Pelajaran --</option>
              {mapelList.map((m) => (
                <option key={m.id} value={m.namaMapel}>
                  {m.namaMapel}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Target Kelas</label>
            <select
              required
              value={kelas}
              onChange={(e) => setKelas(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
            >
              <option value="">-- Pilih Kelas --</option>
              {kelasList.map((k) => (
                <option key={k.id} value={k.namaKelas}>
                  {k.namaKelas}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Durasi (menit)</label>
            <input
              type="number"
              min={1}
              required
              value={durasi}
              onChange={(e) => setDurasi(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-600"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Token</label>
            <input
              required
              value={examToken}
              onChange={(e) => setExamToken(e.target.value.toUpperCase())}
              placeholder="TOKEN"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm uppercase outline-none focus:border-emerald-600"
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
          >
            {editingExamId !== null ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>
              {saving
                ? 'Menyimpan...'
                : editingExamId !== null
                ? 'Perbarui Ujian'
                : 'Simpan Ujian'}
            </span>
          </button>
          {editingExamId !== null && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
          )}
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Nama Ujian</th>
                <th className="px-4 py-3">Mata Pelajaran</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3">Durasi</th>
                <th className="px-4 py-3">Token</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exams.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    Belum ada jadwal ujian. Tambahkan jadwal ujian pertama di atas.
                  </td>
                </tr>
              ) : (
                exams.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium text-slate-900">{ex.nama}</td>
                    <td className="px-4 py-3 text-slate-700">{ex.mapel}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{ex.kelas}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{ex.durasi} mnt</td>
                    <td className="px-4 py-3 font-mono-num font-semibold text-emerald-800">
                      {ex.token}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold ${
                          ex.status === 'AKTIF' ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {ex.status === 'AKTIF' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggle(ex.id)}
                        className={`mr-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          ex.status === 'AKTIF'
                            ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                            : 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                        }`}
                      >
                        {ex.status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(ex)}
                        className="mr-1.5 rounded-lg border border-amber-200 p-1.5 text-amber-700 hover:bg-amber-50"
                        title="Edit Jadwal Ujian"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ex.id)}
                        className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                        title="Hapus"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface MonitoringViewProps {
  sessions: MonitoringSession[];
  wsConnected: boolean;
  mapelList: MasterMapel[];
  kelasList: MasterKelas[];
  token: string;
  onRefresh: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

export function MonitoringView({
  sessions,
  wsConnected,
  mapelList,
  kelasList,
  token,
  onRefresh,
  notify,
  confirmAction,
}: MonitoringViewProps) {
  const [search, setSearch] = useState('');
  const [filterKelas, setFilterKelas] = useState('');
  const [filterMapel, setFilterMapel] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const kpi = useMemo(() => {
    const total = sessions.length;
    const aktif = sessions.filter((x) => x.status === 'SEDANG UJIAN' && x.idleSeconds <= 180).length;
    const selesai = sessions.filter((x) => x.status === 'SELESAI').length;
    const warning = sessions.filter(
      (x) =>
        x.pelanggaran > 0 ||
        (x.status === 'SEDANG UJIAN' && x.idleSeconds > 180) ||
        x.status === 'DIHENTIKAN'
    ).length;
    return { total, aktif, selesai, warning };
  }, [sessions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((x) => {
      if (q && !x.nama.toLowerCase().includes(q)) return false;
      if (filterKelas && x.kelas !== filterKelas) return false;
      if (filterMapel && x.mapel !== filterMapel) return false;
      if (filterStatus === 'TERPUTUS') return x.status === 'SEDANG UJIAN' && x.idleSeconds > 180;
      if (filterStatus === 'PELANGGARAN') return x.pelanggaran > 0;
      if (filterStatus && x.status !== filterStatus) return false;
      return true;
    });
  }, [sessions, search, filterKelas, filterMapel, filterStatus]);

  const handleAction = async (
    id: number,
    aksi: 'RESET' | 'SELESAIKAN' | 'HAPUS' | 'BERSIHKAN_SELESAI',
    label: string
  ) => {
    if (!(await confirmAction(label, aksi !== 'RESET'))) return;
    try {
      await apiJson('/api/admin/monitoring/action', {
        method: 'POST',
        token,
        body: { id, aksi },
      });
      notify('Tindakan monitoring berhasil dijalankan.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menjalankan aksi.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Monitoring Peserta Ujian</h2>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <span
                className={`h-2 w-2 rounded-full ${
                  wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {wsConnected ? 'Live Stream Terhubung' : 'Menghubungkan Ulang'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Pantau progres soal, pelanggaran layar penuh, dan aksi pengawas instan.</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleAction(0, 'BERSIHKAN_SELESAI', 'Bersihkan seluruh log peserta yang sudah Selesai/Direset?')
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Bersihkan Selesai</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Tercatat</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums font-mono-num">
            {kpi.total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Sedang Mengerjakan</p>
          <p className="mt-1 text-2xl font-bold text-sky-700 tabular-nums font-mono-num">
            {kpi.aktif}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Selesai Ujian</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums font-mono-num">
            {kpi.selesai}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pelanggaran / Terputus</p>
          <p className="mt-1 text-2xl font-bold text-red-600 tabular-nums font-mono-num">
            {kpi.warning}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama siswa..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-600"
        />
        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
        >
          <option value="">Semua Kelas</option>
          {kelasList.map((k) => (
            <option key={k.id} value={k.namaKelas}>
              {k.namaKelas}
            </option>
          ))}
        </select>
        <select
          value={filterMapel}
          onChange={(e) => setFilterMapel(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
        >
          <option value="">Semua Mata Pelajaran</option>
          {mapelList.map((m) => (
            <option key={m.id} value={m.namaMapel}>
              {m.namaMapel}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
        >
          <option value="">Semua Status</option>
          <option value="SEDANG UJIAN">Sedang Ujian</option>
          <option value="SELESAI">Selesai</option>
          <option value="TERPUTUS">Terputus (&gt;3 menit)</option>
          <option value="PELANGGARAN">Memiliki Pelanggaran</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-3">No</th>
                <th className="px-3 py-3">Nama Siswa</th>
                <th className="px-3 py-3">Kelas</th>
                <th className="px-3 py-3">Mapel</th>
                <th className="px-3 py-3">Progres</th>
                <th className="px-3 py-3 text-center">Pelanggaran</th>
                <th className="px-3 py-3">Aktif Terakhir</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                    Belum ada peserta ujian aktif tercatat.
                  </td>
                </tr>
              ) : (
                filtered.map((s, idx) => {
                  const pct =
                    s.totalSoal > 0 ? Math.min(100, Math.round((s.terjawab / s.totalSoal) * 100)) : 0;
                  let statusLabel = 'Sedang Ujian';
                  let statusClass = 'text-sky-700';
                  if (s.status === 'SELESAI') {
                    statusLabel = 'Selesai';
                    statusClass = 'text-emerald-700';
                  } else if (s.status === 'DIRESET') {
                    statusLabel = 'Direset';
                    statusClass = 'text-amber-700';
                  } else if (s.status === 'DIHENTIKAN') {
                    statusLabel = 'Dihentikan';
                    statusClass = 'text-red-700';
                  } else if (s.idleSeconds > 180) {
                    statusLabel = `Terputus (${Math.floor(s.idleSeconds / 60)} mnt)`;
                    statusClass = 'text-amber-700';
                  }
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3 tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">{s.nama}</div>
                        {s.keterangan && (
                          <div className="text-xs text-slate-500">{s.keterangan}</div>
                        )}
                      </td>
                      <td className="px-3 py-3 font-medium">{s.kelas}</td>
                      <td className="px-3 py-3 text-slate-700">{s.mapel}</td>
                      <td className="px-3 py-3 min-w-[130px]">
                        <div className="mb-1 flex justify-between text-xs tabular-nums font-mono-num">
                          <span>
                            {s.terjawab}/{s.totalSoal}
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full ${
                              s.status === 'SELESAI' ? 'bg-emerald-600' : 'bg-sky-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums font-mono-num">
                        <span
                          className={`font-semibold ${
                            s.pelanggaran > 0 ? 'text-red-600' : 'text-slate-500'
                          }`}
                        >
                          {s.pelanggaran}x
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono-num text-xs text-slate-500">
                        {s.lastActive}
                      </td>
                      <td className={`px-3 py-3 text-xs font-semibold ${statusClass}`}>
                        {statusLabel}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(
                              s.id,
                              'RESET',
                              `Reset sesi ujian untuk ${s.nama}? Siswa akan dikembalikan ke login.`
                            )
                          }
                          title="Reset Sesi"
                          className="mr-1 rounded-lg border border-amber-200 p-1.5 text-amber-700 hover:bg-amber-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(
                              s.id,
                              'SELESAIKAN',
                              `Paksa selesai ujian untuk ${s.nama}?`
                            )
                          }
                          title="Paksa Selesai"
                          className="mr-1 rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Square className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(s.id, 'HAPUS', `Hapus baris monitoring ${s.nama}?`)
                          }
                          title="Hapus Log"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
