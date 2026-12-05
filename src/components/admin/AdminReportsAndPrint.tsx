import { useMemo, useState } from 'react';
import { Pencil, Printer, RefreshCw, Save, Trash2, X } from 'lucide-react';
import type {
  ExamResult,
  ExamSchedule,
  MasterGuru,
  MasterKelas,
  MasterMapel,
  MasterSiswa,
  MonitoringSession,
  SchoolSettings,
} from '../../types.ts';
import { apiJson } from '../../utils/api.ts';
import { formatTanggalIndo, isSafeImageSrc } from '../../utils/format.ts';

interface RekapNilaiViewProps {
  results: ExamResult[];
  mapelList: MasterMapel[];
  kelasList: MasterKelas[];
  settings: SchoolSettings;
  token: string;
  onRefresh: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

export function RekapNilaiView({
  results,
  mapelList,
  kelasList,
  settings,
  token,
  onRefresh,
  notify,
  confirmAction,
}: RekapNilaiViewProps) {
  const [filterKelas, setFilterKelas] = useState('');
  const [filterMapel, setFilterMapel] = useState('');
  const [searchNama, setSearchNama] = useState('');
  const [editingResult, setEditingResult] = useState<ExamResult | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const leaderboardCards = useMemo(() => {
    const grouped: Record<string, ExamResult[]> = {};
    for (const r of results) {
      const m = r.mapel || 'Umum';
      (grouped[m] ??= []).push(r);
    }
    return Object.keys(grouped)
      .sort()
      .map((mapel) => ({
        mapel,
        top3: [...grouped[mapel]].sort((a, b) => b.nilai - a.nilai).slice(0, 3),
      }));
  }, [results]);

  const filtered = useMemo(() => {
    const q = searchNama.trim().toLowerCase();
    return results
      .filter(
        (r) =>
          (!filterKelas || r.kelas === filterKelas) &&
          (!filterMapel || r.mapel === filterMapel) &&
          (!q || r.nama.toLowerCase().includes(q))
      )
      .sort((a, b) => b.nilai - a.nilai);
  }, [results, filterKelas, filterMapel, searchNama]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingResult) return;
    setSavingEdit(true);
    try {
      await apiJson(`/api/admin/results/${editingResult.id}`, {
        method: 'PUT',
        token,
        body: {
          nama: editingResult.nama,
          kelas: editingResult.kelas,
          mapel: editingResult.mapel,
          nilai: Number(editingResult.nilai) || 0,
          jumlahBenar: Number(editingResult.jumlahBenar) || 0,
          totalSoal: Number(editingResult.totalSoal) || 0,
          pelanggaran: Number(editingResult.pelanggaran) || 0,
        },
      });
      notify('Nilai siswa berhasil diperbarui.', 'success');
      setEditingResult(null);
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui nilai.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!(await confirmAction('Hapus data nilai siswa ini?', true))) return;
    try {
      await apiJson(`/api/admin/results/${id}`, { method: 'DELETE', token });
      if (editingResult?.id === id) setEditingResult(null);
      notify('Data nilai dihapus.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Rekap Nilai Siswa</h2>
          <p className="text-xs text-slate-500">
            Lihat peringkat hasil asesmen, edit atau hapus nilai siswa, dan cetak laporan nilai.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Filters */}
      <div className="no-print grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <input
          value={searchNama}
          onChange={(e) => setSearchNama(e.target.value)}
          placeholder="Cari nama siswa..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
        />

        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">Semua Mata Pelajaran</option>
          {mapelList.map((m) => (
            <option key={m.id} value={m.namaMapel}>
              {m.namaMapel}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak / PDF</span>
        </button>
      </div>

      {/* Edit Result Modal / Card */}
      {editingResult && (
        <form
          onSubmit={handleSaveEdit}
          className="no-print rounded-xl border border-amber-300 bg-amber-50/60 p-5 shadow-xs"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Edit Nilai Siswa: {editingResult.nama}
            </h3>
            <button
              type="button"
              onClick={() => setEditingResult(null)}
              className="rounded p-1 text-slate-500 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Siswa</label>
              <input
                required
                value={editingResult.nama}
                onChange={(e) =>
                  setEditingResult((prev) => (prev ? { ...prev, nama: e.target.value } : null))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Kelas</label>
              <input
                required
                value={editingResult.kelas}
                onChange={(e) =>
                  setEditingResult((prev) =>
                    prev ? { ...prev, kelas: e.target.value.toUpperCase() } : null
                  )
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Mata Pelajaran</label>
              <input
                required
                value={editingResult.mapel}
                onChange={(e) =>
                  setEditingResult((prev) => (prev ? { ...prev, mapel: e.target.value } : null))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Benar</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={editingResult.jumlahBenar}
                onChange={(e) =>
                  setEditingResult((prev) =>
                    prev ? { ...prev, jumlahBenar: Number(e.target.value) } : null
                  )
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Nilai Akhir</label>
              <input
                type="number"
                min={0}
                max={100}
                required
                value={editingResult.nilai}
                onChange={(e) =>
                  setEditingResult((prev) =>
                    prev ? { ...prev, nilai: Number(e.target.value) } : null
                  )
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingEdit ? 'Menyimpan...' : 'Simpan Perubahan Nilai'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingResult(null)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Summary Cards */}
      <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {leaderboardCards.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada nilai ujian yang masuk.
          </div>
        ) : (
          leaderboardCards.map((c) => (
            <button
              key={c.mapel}
              type="button"
              onClick={() => setFilterMapel(c.mapel === filterMapel ? '' : c.mapel)}
              className={`rounded-xl border p-4 text-left transition-all hover:border-emerald-400 hover:shadow-sm ${
                filterMapel === c.mapel
                  ? 'border-emerald-600 bg-emerald-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <p className="truncate text-sm font-bold text-emerald-800">{c.mapel}</p>
              <div className="mt-2 space-y-1">
                {c.top3.map((x, idx) => (
                  <div
                    key={x.id}
                    className="flex items-center justify-between border-b border-slate-100 py-1 text-xs"
                  >
                    <span className="truncate pr-2 text-slate-700">
                      {idx + 1}. {x.nama} ({x.kelas})
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums font-mono-num">
                      {x.nilai}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-right text-xs font-semibold text-emerald-700">
                {filterMapel === c.mapel ? 'Tampilkan semua mapel' : 'Filter mapel ini \u2192'}
              </p>
            </button>
          ))
        )}
      </div>

      {/* Printable Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="mb-4">
          <KopSuratBlock settings={settings} />
          <div className="text-center">
            <h3 className="text-base font-bold text-slate-900">
              REKAP NILAI HASIL ASESMEN SISWA
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Mata Pelajaran: {filterMapel || 'Semua Mata Pelajaran'}{' '}
              {filterKelas ? `· Kelas ${filterKelas}` : ''}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-300 text-left text-xs sm:text-sm">
            <thead className="bg-emerald-50 text-xs font-semibold text-emerald-950">
              <tr>
                <th className="border border-slate-300 px-3 py-2 text-center w-10">No</th>
                <th className="border border-slate-300 px-3 py-2">Tanggal</th>
                <th className="border border-slate-300 px-3 py-2">Nama Siswa</th>
                <th className="border border-slate-300 px-3 py-2 text-center">Kelas</th>
                <th className="border border-slate-300 px-3 py-2">Mata Pelajaran</th>
                <th className="border border-slate-300 px-3 py-2 text-center">Benar</th>
                <th className="border border-slate-300 px-3 py-2 text-center">Nilai</th>
                <th className="border border-slate-300 px-3 py-2 text-center">Rank</th>
                <th className="no-print border border-slate-300 px-3 py-2 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="border border-slate-300 px-4 py-8 text-center text-slate-500">
                    Tidak ada data nilai untuk filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((r, i) => (
                  <tr key={r.id}>
                    <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">
                      {i + 1}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 font-mono-num text-xs">
                      {r.timestamp.split(' ')[0]}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 font-medium">{r.nama}</td>
                    <td className="border border-slate-300 px-3 py-2 text-center">{r.kelas}</td>
                    <td className="border border-slate-300 px-3 py-2">{r.mapel}</td>
                    <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">
                      {r.jumlahBenar}/{r.totalSoal}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-center font-bold tabular-nums font-mono-num">
                      {r.nilai}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">
                      {i + 1}
                    </td>
                    <td className="no-print border border-slate-300 px-3 py-2 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditingResult({ ...r })}
                        className="mr-1 rounded p-1 text-amber-700 hover:bg-amber-50"
                        title="Edit Nilai"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        className="rounded p-1 text-red-600 hover:bg-red-50"
                        title="Hapus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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

interface PusatCetakViewProps {
  settings: SchoolSettings;
  siswaList: MasterSiswa[];
  guruList: MasterGuru[];
  kelasList: MasterKelas[];
  mapelList: MasterMapel[];
  exams: ExamSchedule[];
  monitoring: MonitoringSession[];
}

export function PusatCetakView({
  settings,
  siswaList,
  guruList,
  kelasList,
  mapelList,
  exams,
  monitoring,
}: PusatCetakViewProps) {
  const today = new Date().toISOString().split('T')[0];
  const [subTab, setSubTab] = useState<'kartu' | 'hadir' | 'berita'>('kartu');

  // Kartu Peserta filters
  const [kartuKelas, setKartuKelas] = useState('');
  const [kartuCari, setKartuCari] = useState('');
  const [kartuShowToken, setKartuShowToken] = useState<'YA' | 'TIDAK'>('YA');

  // Daftar Hadir controls
  const [hadirKelas, setHadirKelas] = useState(kelasList[0]?.namaKelas || '7A');
  const [hadirMapel, setHadirMapel] = useState(mapelList[0]?.namaMapel || '');
  const [hadirTanggal, setHadirTanggal] = useState(today);
  const [hadirRuang, setHadirRuang] = useState('Ruang 1 / Sesi 1');
  const [hadirJam, setHadirJam] = useState('07.30 - 09.00 WIB');
  const [hadirPengawas, setHadirPengawas] = useState('');
  const [hadirNip, setHadirNip] = useState('-');

  // Berita Acara controls
  const [baKelas, setBaKelas] = useState(kelasList[0]?.namaKelas || '7A');
  const [baMapel, setBaMapel] = useState(mapelList[0]?.namaMapel || '');
  const [baTanggal, setBaTanggal] = useState(today);
  const [baRuang, setBaRuang] = useState('Ruang 1');
  const [baWaktu, setBaWaktu] = useState('07.30 - 09.00 WIB');
  const [baTotalOverride, setBaTotalOverride] = useState<number | null>(null);
  const [baHadirOverride, setBaHadirOverride] = useState<number | null>(null);
  const [baNamaAbsen, setBaNamaAbsen] = useState('Nihil');
  const [baCatatan, setBaCatatan] = useState(
    'Ujian berlangsung dengan tertib, aman, dan lancar tanpa kendala berarti.'
  );
  const [baPengawas, setBaPengawas] = useState('');
  const [baProktor, setBaProktor] = useState(settings.proktor || '');

  const kartuStudents = useMemo(() => {
    const q = kartuCari.trim().toLowerCase();
    return siswaList.filter(
      (s) =>
        (!kartuKelas || s.kelas === kartuKelas) &&
        (!q || `${s.nama} ${s.nis} ${s.noPeserta}`.toLowerCase().includes(q))
    );
  }, [siswaList, kartuKelas, kartuCari]);

  const hadirStudents = useMemo(
    () => siswaList.filter((s) => !hadirKelas || s.kelas === hadirKelas),
    [siswaList, hadirKelas]
  );

  const autoBaTotal = useMemo(
    () => siswaList.filter((s) => !baKelas || s.kelas === baKelas).length,
    [siswaList, baKelas]
  );
  const autoBaHadir = useMemo(() => {
    const monCount = monitoring.filter(
      (m) => (!baKelas || m.kelas === baKelas) && (!baMapel || m.mapel === baMapel)
    ).length;
    return Math.min(autoBaTotal, monCount || autoBaTotal);
  }, [monitoring, baKelas, baMapel, autoBaTotal]);

  const baTotal = baTotalOverride ?? autoBaTotal;
  const baHadir = baHadirOverride ?? autoBaHadir;
  const baAbsen = Math.max(0, baTotal - baHadir);

  const tglNow = formatTanggalIndo(today).full;
  const tglHadir = formatTanggalIndo(hadirTanggal);
  const tglBa = formatTanggalIndo(baTanggal);
  const hasLogo = isSafeImageSrc(settings.logoUrl);

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Pusat Cetak Administrasi Ujian</h2>
          <p className="text-xs text-slate-500">
            Cetak Kartu Peserta, Daftar Hadir, dan Berita Acara dengan Kop Surat resmi sekolah.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak Dokumen / Simpan PDF</span>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="no-print flex flex-wrap gap-2">
        {[
          { key: 'kartu', label: 'Kartu Peserta Ujian' },
          { key: 'hadir', label: 'Daftar Hadir' },
          { key: 'berita', label: 'Berita Acara' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSubTab(t.key as 'kartu' | 'hadir' | 'berita')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              subTab === t.key
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <datalist id="datalist-guru-cetak">
        {guruList.map((g) => (
          <option key={g.id} value={g.nama} />
        ))}
      </datalist>

      {/* Controls */}
      {subTab === 'kartu' && (
        <div className="no-print grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Filter Kelas</label>
            <select
              value={kartuKelas}
              onChange={(e) => setKartuKelas(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Semua Kelas</option>
              {kelasList.map((k) => (
                <option key={k.id} value={k.namaKelas}>
                  {k.namaKelas}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Cari Nama Siswa</label>
            <input
              value={kartuCari}
              onChange={(e) => setKartuCari(e.target.value)}
              placeholder="Ketik nama / NIS..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Info Jadwal &amp; Token</label>
            <select
              value={kartuShowToken}
              onChange={(e) => setKartuShowToken(e.target.value as 'YA' | 'TIDAK')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="YA">Tampilkan Ujian Aktif</option>
              <option value="TIDAK">Umum (Tanpa Token)</option>
            </select>
          </div>
        </div>
      )}

      {subTab === 'hadir' && (
        <div className="no-print grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Kelas</label>
            <select
              value={hadirKelas}
              onChange={(e) => setHadirKelas(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {kelasList.map((k) => (
                <option key={k.id} value={k.namaKelas}>
                  {k.namaKelas}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Mata Pelajaran</label>
            <select
              value={hadirMapel}
              onChange={(e) => setHadirMapel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {mapelList.map((m) => (
                <option key={m.id} value={m.namaMapel}>
                  {m.namaMapel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Tanggal</label>
            <input
              type="date"
              value={hadirTanggal}
              onChange={(e) => setHadirTanggal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Ruang / Sesi</label>
            <input
              value={hadirRuang}
              onChange={(e) => setHadirRuang(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Jam Pelaksanaan</label>
            <input
              value={hadirJam}
              onChange={(e) => setHadirJam(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Pengawas Ruang</label>
            <input
              list="datalist-guru-cetak"
              value={hadirPengawas}
              onChange={(e) => setHadirPengawas(e.target.value)}
              placeholder="Pilih / ketik nama pengawas"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">NIP Pengawas</label>
            <input
              value={hadirNip}
              onChange={(e) => setHadirNip(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      )}

      {subTab === 'berita' && (
        <div className="no-print grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Kelas</label>
            <select
              value={baKelas}
              onChange={(e) => {
                setBaKelas(e.target.value);
                setBaTotalOverride(null);
                setBaHadirOverride(null);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {kelasList.map((k) => (
                <option key={k.id} value={k.namaKelas}>
                  {k.namaKelas}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Mata Pelajaran</label>
            <select
              value={baMapel}
              onChange={(e) => setBaMapel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {mapelList.map((m) => (
                <option key={m.id} value={m.namaMapel}>
                  {m.namaMapel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Tanggal</label>
            <input
              type="date"
              value={baTanggal}
              onChange={(e) => setBaTanggal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Ruang / Waktu</label>
            <input
              value={`${baRuang} | ${baWaktu}`}
              onChange={(e) => {
                const [r, w] = e.target.value.split('|').map((s) => s.trim());
                setBaRuang(r || 'Ruang 1');
                if (w) setBaWaktu(w);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Jml Seharusnya</label>
            <input
              type="number"
              min={0}
              value={baTotal}
              onChange={(e) => setBaTotalOverride(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Jml Hadir</label>
            <input
              type="number"
              min={0}
              value={baHadir}
              onChange={(e) => setBaHadirOverride(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Nama Tidak Hadir (Jika Ada)
            </label>
            <input
              value={baNamaAbsen}
              onChange={(e) => setBaNamaAbsen(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Pengawas Ruang</label>
            <input
              list="datalist-guru-cetak"
              value={baPengawas}
              onChange={(e) => setBaPengawas(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Proktor</label>
            <input
              value={baProktor}
              onChange={(e) => setBaProktor(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-4">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Catatan Kejadian</label>
            <input
              value={baCatatan}
              onChange={(e) => setBaCatatan(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      )}

      {/* A4 Printable Sheet */}
      <div className="a4-preview-sheet">
        {subTab === 'kartu' &&
          (kartuStudents.length === 0 ? (
            <div className="py-12 text-center font-sans text-sm text-slate-500">
              Belum ada Data Siswa untuk dicetak. Tambahkan siswa di menu Data Master &rarr; Data Siswa.
            </div>
          ) : (
            <div className="kartu-grid">
              {kartuStudents.map((st) => {
                const jadwalKelas = exams.filter(
                  (u) => u.status === 'AKTIF' && u.kelas === st.kelas
                );
                return (
                  <div key={st.id} className="kartu-peserta-item">
                    <div className="mb-1.5 flex items-center gap-2 border-b-2 border-slate-900 pb-1">
                      {hasLogo && (
                        <img
                          src={settings.logoUrl}
                          alt="Logo"
                          className="h-9 w-9 object-contain"
                        />
                      )}
                      <div className="flex-1 text-center leading-tight">
                        <div className="text-[10px] font-bold">{settings.namaSekolah}</div>
                        <div className="text-[11px] font-extrabold">KARTU PESERTA UJIAN</div>
                        <div className="text-[9px]">
                          {settings.namaUjianAktif} TA {settings.tahunAjaran}
                        </div>
                      </div>
                    </div>
                    <table className="w-full text-[11px]">
                      <tbody>
                        <tr>
                          <td className="w-24 py-0.5">No. Peserta</td>
                          <td className="py-0.5 font-bold">: {st.noPeserta || st.nis || '-'}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">Nama Lengkap</td>
                          <td className="py-0.5 font-bold">: {st.nama}</td>
                        </tr>
                        <tr>
                          <td className="py-0.5">NIS / JK</td>
                          <td className="py-0.5">
                            : {st.nis || '-'} / {st.jk}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-0.5">Kelas / Ruang</td>
                          <td className="py-0.5">
                            : <b>{st.kelas}</b> · {st.ruang} ({st.sesi})
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    {kartuShowToken === 'YA' && (
                      <div className="mt-1 border-t border-dashed border-slate-500 pt-1 text-[10px]">
                        {jadwalKelas.length > 0 ? (
                          <>
                            <b>Jadwal Aktif:</b>{' '}
                            {jadwalKelas.map((u) => `${u.mapel} (${u.token})`).join(', ')}
                          </>
                        ) : (
                          <span className="text-slate-600">
                            Token ujian diumumkan pengawas saat sesi dimulai.
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mt-2 flex items-end justify-between text-[9.5px]">
                      <i>* Wajib dibawa saat ujian</i>
                      <div className="text-center">
                        {settings.kotaSurat}, {tglNow}
                        <br />
                        Kepala Sekolah
                        <br />
                        <br />
                        <b>
                          <u>{settings.kepalaSekolah}</u>
                        </b>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {subTab === 'hadir' && (
          <div>
            <KopSuratBlock settings={settings} />
            <div className="mb-3 text-center">
              <div className="text-[15px] font-extrabold underline">
                DAFTAR HADIR PESERTA UJIAN
              </div>
              <div className="text-[12px] font-bold">
                {settings.namaUjianAktif} · TAHUN AJARAN {settings.tahunAjaran}
              </div>
            </div>
            <table className="mb-3 w-full text-[12px]">
              <tbody>
                <tr>
                  <td className="w-32">Mata Pelajaran</td>
                  <td>
                    : <b>{hadirMapel || '-'}</b>
                  </td>
                  <td className="w-28">Hari / Tanggal</td>
                  <td>
                    : {tglHadir.hari}, {tglHadir.full}
                  </td>
                </tr>
                <tr>
                  <td>Kelas</td>
                  <td>
                    : <b>{hadirKelas || 'Semua Kelas'}</b>
                  </td>
                  <td>Waktu</td>
                  <td>: {hadirJam}</td>
                </tr>
                <tr>
                  <td>Ruang / Sesi</td>
                  <td>: {hadirRuang}</td>
                  <td>Jumlah Peserta</td>
                  <td>: {hadirStudents.length} siswa</td>
                </tr>
              </tbody>
            </table>
            <table className="doc-table-formal">
              <thead>
                <tr>
                  <th style={{ width: '36px' }}>No</th>
                  <th style={{ width: '110px' }}>No. Peserta</th>
                  <th>Nama Lengkap Siswa</th>
                  <th style={{ width: '36px' }}>L/P</th>
                  <th style={{ width: '58px' }}>Kelas</th>
                  <th colSpan={2} style={{ width: '185px' }}>
                    Tanda Tangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {hadirStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-5 text-center">
                      Belum ada siswa pada kelas ini di Data Master.
                    </td>
                  </tr>
                ) : (
                  hadirStudents.map((st, idx) => (
                    <tr key={st.id}>
                      <td className="text-center">{idx + 1}</td>
                      <td className="text-center">{st.noPeserta || st.nis || '-'}</td>
                      <td>{st.nama}</td>
                      <td className="text-center">{st.jk}</td>
                      <td className="text-center">{st.kelas}</td>
                      <td className="text-[11px]">{idx % 2 === 0 ? `${idx + 1}. ..............` : ''}</td>
                      <td className="text-[11px]">{idx % 2 === 1 ? `${idx + 1}. ..............` : ''}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <div className="ttd-grid">
              <div>
                Keterangan Kehadiran:
                <br />
                Hadir: ......... siswa &nbsp;&nbsp; Tidak Hadir: ......... siswa
              </div>
              <div className="text-center">
                {settings.kotaSurat}, {tglHadir.full}
                <br />
                Pengawas Ruang,
                <br />
                <br />
                <br />
                <b>
                  <u>{hadirPengawas || '............................'}</u>
                </b>
                <br />
                NIP. {hadirNip}
              </div>
            </div>
          </div>
        )}

        {subTab === 'berita' && (
          <div>
            <KopSuratBlock settings={settings} />
            <div className="mb-4 text-center">
              <div className="text-[15px] font-extrabold underline">
                BERITA ACARA PENYELENGGARAAN UJIAN
              </div>
              <div className="text-[12px] font-bold">
                {settings.namaUjianAktif} · TAHUN AJARAN {settings.tahunAjaran}
              </div>
            </div>
            <p className="text-justify text-[13px] leading-relaxed">
              Pada hari ini <b>{tglBa.hari}</b> tanggal <b>{tglBa.tgl}</b> bulan{' '}
              <b>{tglBa.bulan}</b> tahun <b>{tglBa.tahun}</b>, bertempat di{' '}
              <b>{settings.namaSekolah}</b>, telah diselenggarakan kegiatan{' '}
              <b>{settings.namaUjianAktif}</b> dengan rincian pelaksanaan sebagai berikut:
            </p>
            <table className="my-3 w-full text-[13px]">
              <tbody>
                <tr>
                  <td className="w-48 py-1">1. Mata Pelajaran</td>
                  <td>
                    : <b>{baMapel || '-'}</b>
                  </td>
                </tr>
                <tr>
                  <td className="py-1">2. Kelas / Ruang Ujian</td>
                  <td>
                    : <b>{baKelas || '-'}</b> / {baRuang}
                  </td>
                </tr>
                <tr>
                  <td className="py-1">3. Waktu Pelaksanaan</td>
                  <td>: {baWaktu}</td>
                </tr>
                <tr>
                  <td className="py-1">4. Jumlah Peserta Seharusnya</td>
                  <td>: {baTotal} orang</td>
                </tr>
                <tr>
                  <td className="py-1">5. Jumlah Peserta Hadir</td>
                  <td>: {baHadir} orang</td>
                </tr>
                <tr>
                  <td className="py-1">6. Jumlah Tidak Hadir</td>
                  <td>
                    : {baAbsen} orang ({baNamaAbsen || 'Nihil'})
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="mb-4 min-h-[68px] border border-slate-900 p-2.5 text-[12.5px]">
              <b>Catatan Kejadian Khusus Selama Ujian:</b>
              <br />
              {baCatatan || '-'}
            </div>
            <p className="text-[13px] leading-relaxed">
              Demikian Berita Acara ini dibuat dengan sesungguhnya untuk dapat dipergunakan sebagaimana mestinya.
            </p>
            <div className="ttd-grid">
              <div className="text-center">
                Proktor / Panitia Ujian,
                <br />
                <br />
                <br />
                <br />
                <b>
                  <u>{baProktor || '............................'}</u>
                </b>
                <br />
                NIP. {settings.nipProktor || '-'}
              </div>
              <div className="text-center">
                {settings.kotaSurat}, {tglBa.full}
                <br />
                Pengawas Ruang,
                <br />
                <br />
                <br />
                <br />
                <b>
                  <u>{baPengawas || '............................'}</u>
                </b>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function KopSuratBlock({ settings }: { settings: SchoolSettings }) {
  if (settings.kopSuratMode === 'gambar' && isSafeImageSrc(settings.kopSuratUrl)) {
    return (
      <div className="mb-3 border-b-2 border-slate-900 pb-2 text-center">
        <img
          src={settings.kopSuratUrl}
          alt="Kop Surat Resmi Sekolah"
          referrerPolicy="no-referrer"
          className="kop-surat-banner-img"
        />
      </div>
    );
  }
  const hasLogo = isSafeImageSrc(settings.logoUrl);
  return (
    <div className="kop-surat-box">
      {hasLogo && (
        <img
          src={settings.logoUrl}
          alt="Logo"
          referrerPolicy="no-referrer"
          className="kop-surat-logo"
        />
      )}
      <div className="kop-surat-text">
        <div className="text-[12px] font-bold uppercase">{settings.namaYayasan}</div>
        <div className="text-[20px] font-extrabold uppercase">{settings.namaSekolah}</div>
        <div className="text-[12px] font-bold">
          {settings.subJudulSekolah}
          {settings.akreditasi ? ` · ${settings.akreditasi}` : ''}
        </div>
        <div className="mt-0.5 text-[11px]">
          {settings.alamatSekolah}
          {settings.npsn && settings.npsn !== '-' ? ` | NPSN: ${settings.npsn}` : ''}
          <br />
          {settings.kontakSekolah}
        </div>
      </div>
    </div>
  );
}
