import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Pencil, RefreshCw, Save, Trash2 } from 'lucide-react';
import type {
  MasterGuru,
  MasterKelas,
  MasterMapel,
  MasterSiswa,
  SchoolSettings,
} from '../../types.ts';
import { apiJson } from '../../utils/api.ts';
import { compressImageFile, isSafeImageSrc, parseCSVLine } from '../../utils/format.ts';
import { KopSuratBlock } from './AdminReportsAndPrint.tsx';

interface DataMasterViewProps {
  mapelList: MasterMapel[];
  guruList: MasterGuru[];
  siswaList: MasterSiswa[];
  kelasList: MasterKelas[];
  token: string;
  onRefresh: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

export function DataMasterView({
  mapelList,
  guruList,
  siswaList,
  kelasList,
  token,
  onRefresh,
  notify,
  confirmAction,
}: DataMasterViewProps) {
  const [subTab, setSubTab] = useState<'mapel' | 'guru' | 'siswa' | 'kelas'>('mapel');

  // Mapel form
  const [mapelId, setMapelId] = useState<number | undefined>();
  const [mapelKode, setMapelKode] = useState('');
  const [mapelNama, setMapelNama] = useState('');
  const [mapelKelompok, setMapelKelompok] = useState('Umum');
  const [mapelKkm, setMapelKkm] = useState(75);
  const [mapelGuru, setMapelGuru] = useState('');

  // Guru form
  const [guruId, setGuruId] = useState<number | undefined>();
  const [guruNip, setGuruNip] = useState('');
  const [guruNama, setGuruNama] = useState('');
  const [guruJabatan, setGuruJabatan] = useState('Guru Mapel');
  const [guruMapel, setGuruMapel] = useState('');
  const [guruHp, setGuruHp] = useState('');

  // Siswa form + filter
  const [siswaId, setSiswaId] = useState<number | undefined>();
  const [siswaNis, setSiswaNis] = useState('');
  const [siswaNopes, setSiswaNopes] = useState('');
  const [siswaNama, setSiswaNama] = useState('');
  const [siswaJk, setSiswaJk] = useState<'L' | 'P'>('L');
  const [siswaKelas, setSiswaKelas] = useState(kelasList[0]?.namaKelas || '7A');
  const [siswaRuang, setSiswaRuang] = useState('Ruang 1');
  const [siswaSesi, setSiswaSesi] = useState('Sesi 1');
  const [siswaCari, setSiswaCari] = useState('');
  const [siswaFilterKelas, setSiswaFilterKelas] = useState('');
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Kelas form
  const [kelasId, setKelasId] = useState<number | undefined>();
  const [kelasNama, setKelasNama] = useState('');
  const [kelasTingkat, setKelasTingkat] = useState('7');
  const [kelasWali, setKelasWali] = useState('');
  const [kelasRuang, setKelasRuang] = useState('Ruang 1');
  const [kelasKapasitas, setKelasKapasitas] = useState(32);

  const filteredSiswa = useMemo(() => {
    const q = siswaCari.trim().toLowerCase();
    return siswaList.filter(
      (s) =>
        (!siswaFilterKelas || s.kelas === siswaFilterKelas) &&
        (!q || `${s.nama} ${s.nis} ${s.noPeserta}`.toLowerCase().includes(q))
    );
  }, [siswaList, siswaCari, siswaFilterKelas]);

  const resetMapel = () => {
    setMapelId(undefined);
    setMapelKode('');
    setMapelNama('');
    setMapelKelompok('Umum');
    setMapelKkm(75);
    setMapelGuru('');
  };

  const resetGuru = () => {
    setGuruId(undefined);
    setGuruNip('');
    setGuruNama('');
    setGuruJabatan('Guru Mapel');
    setGuruMapel('');
    setGuruHp('');
  };

  const resetSiswa = () => {
    setSiswaId(undefined);
    setSiswaNis('');
    setSiswaNopes('');
    setSiswaNama('');
    setSiswaJk('L');
    setSiswaRuang('Ruang 1');
    setSiswaSesi('Sesi 1');
  };

  const resetKelas = () => {
    setKelasId(undefined);
    setKelasNama('');
    setKelasTingkat('7');
    setKelasWali('');
    setKelasRuang('Ruang 1');
    setKelasKapasitas(32);
  };

  const saveMapel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/admin/master/mapel', {
        method: 'POST',
        token,
        body: {
          id: mapelId,
          kode: mapelKode,
          namaMapel: mapelNama,
          kelompok: mapelKelompok,
          kkm: mapelKkm,
          guruPengampu: mapelGuru,
        },
      });
      resetMapel();
      notify('Mata pelajaran disimpan.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan mapel.', 'error');
    }
  };

  const saveGuru = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/admin/master/guru', {
        method: 'POST',
        token,
        body: {
          id: guruId,
          nip: guruNip,
          nama: guruNama,
          jabatan: guruJabatan,
          mapel: guruMapel,
          noHp: guruHp,
        },
      });
      resetGuru();
      notify('Data guru disimpan.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan guru.', 'error');
    }
  };

  const saveSiswa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/admin/master/siswa', {
        method: 'POST',
        token,
        body: {
          id: siswaId,
          nis: siswaNis,
          noPeserta: siswaNopes,
          nama: siswaNama,
          jk: siswaJk,
          kelas: siswaKelas,
          ruang: siswaRuang,
          sesi: siswaSesi,
        },
      });
      resetSiswa();
      notify('Data siswa disimpan.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan siswa.', 'error');
    }
  };

  const saveKelas = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/admin/master/kelas', {
        method: 'POST',
        token,
        body: {
          id: kelasId,
          namaKelas: kelasNama.toUpperCase(),
          tingkat: kelasTingkat,
          waliKelas: kelasWali,
          ruang: kelasRuang,
          kapasitas: kelasKapasitas,
        },
      });
      resetKelas();
      notify('Data kelas disimpan.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan kelas.', 'error');
    }
  };

  const deleteMasterItem = async (type: 'mapel' | 'guru' | 'siswa' | 'kelas', id: number, label: string) => {
    if (!(await confirmAction(`Hapus ${label} ini?`, true))) return;
    try {
      await apiJson(`/api/admin/master/${type}/${id}`, { method: 'DELETE', token });
      notify('Data berhasil dihapus.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus data.', 'error');
    }
  };

  const downloadCsvTemplate = () => {
    const csv = 'NIS,NoPeserta,Nama,JK,Kelas,Ruang,Sesi\n2026001,ASAS-07-001,"Ahmad Hidayat",L,7A,Ruang 1,Sesi 1\n';
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Template_Siswa_SMP_AL_FALAH.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const lines = String(reader.result || '')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .filter((x) => x.trim());
      const list: Array<{
        nis: string;
        noPeserta: string;
        nama: string;
        jk: 'L' | 'P';
        kelas: string;
        ruang: string;
        sesi: string;
      }> = [];
      for (let i = 1; i < lines.length; i++) {
        const c = parseCSVLine(lines[i]);
        if (c.length >= 5 && c[2]?.trim()) {
          list.push({
            nis: c[0]?.trim() || '',
            noPeserta: c[1]?.trim() || '',
            nama: c[2].trim(),
            jk: c[3]?.trim().toUpperCase() === 'P' ? 'P' : 'L',
            kelas: c[4]?.trim().toUpperCase() || '7A',
            ruang: c[5]?.trim() || 'Ruang 1',
            sesi: c[6]?.trim() || 'Sesi 1',
          });
        }
      }
      if (!list.length) {
        notify('Format CSV tidak valid atau kosong.', 'warning');
        return;
      }
      try {
        const res = await apiJson<{ saved: number }>('/api/admin/master/siswa/batch', {
          method: 'POST',
          token,
          body: { list },
        });
        notify(`Berhasil impor ${res.saved} data siswa.`, 'success');
        onRefresh();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal impor CSV.', 'error');
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Data Master Sekolah</h2>
        <p className="text-xs text-slate-500">
          Kelola daftar mata pelajaran, guru pengampu, peserta didik (beserta impor CSV), dan rombel kelas.
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'mapel', label: `Mata Pelajaran (${mapelList.length})` },
          { key: 'guru', label: `Data Guru (${guruList.length})` },
          { key: 'siswa', label: `Data Siswa (${siswaList.length})` },
          { key: 'kelas', label: `Data Kelas (${kelasList.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSubTab(t.key as 'mapel' | 'guru' | 'siswa' | 'kelas')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold tabular-nums transition-colors ${
              subTab === t.key
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <datalist id="datalist-guru-master">
        {guruList.map((g) => (
          <option key={g.id} value={g.nama} />
        ))}
      </datalist>

      {/* MAPEL */}
      {subTab === 'mapel' && (
        <div className="space-y-5">
          <form onSubmit={saveMapel} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-emerald-800">
              {mapelId ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <input
                value={mapelKode}
                onChange={(e) => setMapelKode(e.target.value)}
                placeholder="Kode (MP-01)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={mapelNama}
                onChange={(e) => setMapelNama(e.target.value)}
                placeholder="Nama Mata Pelajaran"
                className="md:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={mapelKelompok}
                onChange={(e) => setMapelKelompok(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option>Umum</option>
                <option>Wajib</option>
                <option>Keagamaan</option>
                <option>Muatan Lokal</option>
                <option>Keterampilan</option>
              </select>
              <input
                type="number"
                min={0}
                max={100}
                value={mapelKkm}
                onChange={(e) => setMapelKkm(Number(e.target.value))}
                placeholder="KKM"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
              <input
                list="datalist-guru-master"
                value={mapelGuru}
                onChange={(e) => setMapelGuru(e.target.value)}
                placeholder="Guru Pengampu"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Mapel</span>
              </button>
              <button
                type="button"
                onClick={resetMapel}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
              >
                Reset
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-3">No</th>
                    <th className="px-3 py-3">Kode</th>
                    <th className="px-3 py-3">Nama Mata Pelajaran</th>
                    <th className="px-3 py-3">Kelompok</th>
                    <th className="px-3 py-3">KKM</th>
                    <th className="px-3 py-3">Guru Pengampu</th>
                    <th className="px-3 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mapelList.map((m, i) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-2.5 font-mono-num text-xs">{m.kode}</td>
                      <td className="px-3 py-2.5 font-medium">{m.namaMapel}</td>
                      <td className="px-3 py-2.5 text-slate-600">{m.kelompok}</td>
                      <td className="px-3 py-2.5 tabular-nums">{m.kkm}</td>
                      <td className="px-3 py-2.5 text-slate-600">{m.guruPengampu || '-'}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setMapelId(m.id);
                            setMapelKode(m.kode);
                            setMapelNama(m.namaMapel);
                            setMapelKelompok(m.kelompok);
                            setMapelKkm(m.kkm);
                            setMapelGuru(m.guruPengampu);
                          }}
                          className="mr-1 rounded p-1.5 text-amber-700 hover:bg-amber-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMasterItem('mapel', m.id, 'mata pelajaran')}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* GURU */}
      {subTab === 'guru' && (
        <div className="space-y-5">
          <form onSubmit={saveGuru} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-emerald-800">
              {guruId ? 'Edit Data Guru' : 'Tambah Data Guru'}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <input
                value={guruNip}
                onChange={(e) => setGuruNip(e.target.value)}
                placeholder="NIP / NUPTK"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={guruNama}
                onChange={(e) => setGuruNama(e.target.value)}
                placeholder="Nama Lengkap & Gelar"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={guruJabatan}
                onChange={(e) => setGuruJabatan(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option>Guru Mapel</option>
                <option>Wali Kelas</option>
                <option>Pengawas Ujian</option>
                <option>Proktor</option>
                <option>Kepala Sekolah</option>
              </select>
              <select
                value={guruMapel}
                onChange={(e) => setGuruMapel(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">- Umum -</option>
                {mapelList.map((m) => (
                  <option key={m.id} value={m.namaMapel}>
                    {m.namaMapel}
                  </option>
                ))}
              </select>
              <input
                value={guruHp}
                onChange={(e) => setGuruHp(e.target.value)}
                placeholder="No. HP / WA"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Guru</span>
              </button>
              <button
                type="button"
                onClick={resetGuru}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
              >
                Reset
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-3">No</th>
                    <th className="px-3 py-3">NIP</th>
                    <th className="px-3 py-3">Nama Guru</th>
                    <th className="px-3 py-3">Jabatan</th>
                    <th className="px-3 py-3">Mapel</th>
                    <th className="px-3 py-3">No. HP</th>
                    <th className="px-3 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {guruList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        Belum ada data guru.
                      </td>
                    </tr>
                  ) : (
                    guruList.map((g, i) => (
                      <tr key={g.id}>
                        <td className="px-3 py-2.5 tabular-nums">{i + 1}</td>
                        <td className="px-3 py-2.5 font-mono-num text-xs">{g.nip}</td>
                        <td className="px-3 py-2.5 font-medium">{g.nama}</td>
                        <td className="px-3 py-2.5">{g.jabatan}</td>
                        <td className="px-3 py-2.5 text-slate-600">{g.mapel || '-'}</td>
                        <td className="px-3 py-2.5 text-slate-600">{g.noHp || '-'}</td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setGuruId(g.id);
                              setGuruNip(g.nip);
                              setGuruNama(g.nama);
                              setGuruJabatan(g.jabatan);
                              setGuruMapel(g.mapel);
                              setGuruHp(g.noHp);
                            }}
                            className="mr-1 rounded p-1.5 text-amber-700 hover:bg-amber-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMasterItem('guru', g.id, 'data guru')}
                            className="rounded p-1.5 text-red-600 hover:bg-red-50"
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
      )}

      {/* SISWA */}
      {subTab === 'siswa' && (
        <div className="space-y-5">
          <form onSubmit={saveSiswa} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-emerald-800">
                {siswaId ? 'Edit Data Siswa' : 'Tambah Data Siswa'}
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Template CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Import CSV Siswa</span>
                </button>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => handleImportCsv(e.target.files?.[0])}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
              <input
                value={siswaNis}
                onChange={(e) => setSiswaNis(e.target.value)}
                placeholder="NIS / NISN"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={siswaNopes}
                onChange={(e) => setSiswaNopes(e.target.value)}
                placeholder="No. Peserta"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={siswaNama}
                onChange={(e) => setSiswaNama(e.target.value)}
                placeholder="Nama Lengkap"
                className="md:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={siswaJk}
                onChange={(e) => setSiswaJk(e.target.value === 'P' ? 'P' : 'L')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="L">L</option>
                <option value="P">P</option>
              </select>
              <select
                required
                value={siswaKelas}
                onChange={(e) => setSiswaKelas(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {kelasList.map((k) => (
                  <option key={k.id} value={k.namaKelas}>
                    {k.namaKelas}
                  </option>
                ))}
              </select>
              <input
                value={siswaRuang}
                onChange={(e) => setSiswaRuang(e.target.value)}
                placeholder="Ruang"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Siswa</span>
              </button>
              <button
                type="button"
                onClick={resetSiswa}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
              >
                Reset
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-3">
              <input
                value={siswaCari}
                onChange={(e) => setSiswaCari(e.target.value)}
                placeholder="Cari nama / NIS / No. Peserta..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <select
                value={siswaFilterKelas}
                onChange={(e) => setSiswaFilterKelas(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="">Semua Kelas</option>
                {kelasList.map((k) => (
                  <option key={k.id} value={k.namaKelas}>
                    {k.namaKelas}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">No</th>
                    <th className="px-3 py-2.5">NIS</th>
                    <th className="px-3 py-2.5">No. Peserta</th>
                    <th className="px-3 py-2.5">Nama Siswa</th>
                    <th className="px-3 py-2.5">JK</th>
                    <th className="px-3 py-2.5">Kelas</th>
                    <th className="px-3 py-2.5">Ruang</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSiswa.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                        Belum ada data siswa.
                      </td>
                    </tr>
                  ) : (
                    filteredSiswa.map((s, i) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2 tabular-nums">{i + 1}</td>
                        <td className="px-3 py-2 font-mono-num text-xs">{s.nis || '-'}</td>
                        <td className="px-3 py-2 font-mono-num text-xs">{s.noPeserta || '-'}</td>
                        <td className="px-3 py-2 font-medium">{s.nama}</td>
                        <td className="px-3 py-2">{s.jk}</td>
                        <td className="px-3 py-2 font-semibold">{s.kelas}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {s.ruang} ({s.sesi})
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSiswaId(s.id);
                              setSiswaNis(s.nis);
                              setSiswaNopes(s.noPeserta);
                              setSiswaNama(s.nama);
                              setSiswaJk(s.jk);
                              setSiswaKelas(s.kelas);
                              setSiswaRuang(s.ruang);
                              setSiswaSesi(s.sesi);
                            }}
                            className="mr-1 rounded p-1.5 text-amber-700 hover:bg-amber-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMasterItem('siswa', s.id, 'data siswa')}
                            className="rounded p-1.5 text-red-600 hover:bg-red-50"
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
      )}

      {/* KELAS */}
      {subTab === 'kelas' && (
        <div className="space-y-5">
          <form onSubmit={saveKelas} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-emerald-800">
              {kelasId ? 'Edit Data Kelas' : 'Tambah Data Kelas'}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <input
                required
                value={kelasNama}
                onChange={(e) => setKelasNama(e.target.value.toUpperCase())}
                placeholder="Nama Kelas (7A)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
              <select
                value={kelasTingkat}
                onChange={(e) => setKelasTingkat(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="7">Kelas 7</option>
                <option value="8">Kelas 8</option>
                <option value="9">Kelas 9</option>
              </select>
              <input
                list="datalist-guru-master"
                value={kelasWali}
                onChange={(e) => setKelasWali(e.target.value)}
                placeholder="Wali Kelas"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={kelasRuang}
                onChange={(e) => setKelasRuang(e.target.value)}
                placeholder="Ruang Ujian"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={1}
                value={kelasKapasitas}
                onChange={(e) => setKelasKapasitas(Number(e.target.value))}
                placeholder="Kapasitas"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan Kelas</span>
              </button>
              <button
                type="button"
                onClick={resetKelas}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
              >
                Reset
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-3">No</th>
                    <th className="px-3 py-3">Nama Kelas</th>
                    <th className="px-3 py-3">Tingkat</th>
                    <th className="px-3 py-3">Wali Kelas</th>
                    <th className="px-3 py-3">Ruang</th>
                    <th className="px-3 py-3">Kapasitas</th>
                    <th className="px-3 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kelasList.map((k, i) => (
                    <tr key={k.id}>
                      <td className="px-3 py-2.5 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-2.5 font-bold">{k.namaKelas}</td>
                      <td className="px-3 py-2.5">Kelas {k.tingkat}</td>
                      <td className="px-3 py-2.5">{k.waliKelas || '-'}</td>
                      <td className="px-3 py-2.5">{k.ruang}</td>
                      <td className="px-3 py-2.5 tabular-nums">{k.kapasitas}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setKelasId(k.id);
                            setKelasNama(k.namaKelas);
                            setKelasTingkat(k.tingkat);
                            setKelasWali(k.waliKelas);
                            setKelasRuang(k.ruang);
                            setKelasKapasitas(k.kapasitas);
                          }}
                          className="mr-1 rounded p-1.5 text-amber-700 hover:bg-amber-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMasterItem('kelas', k.id, 'kelas')}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface PengaturanViewProps {
  settings: SchoolSettings;
  token: string;
  onSaved: (s: SchoolSettings) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function PengaturanView({ settings, token, onSaved, notify }: PengaturanViewProps) {
  const [form, setForm] = useState<SchoolSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleLogoFile = async (file?: File) => {
    if (!file) return;
    try {
      let dataUrl = await compressImageFile(file, 240, 0.82);
      if (dataUrl.length > 65000) {
        dataUrl = await compressImageFile(file, 180, 0.72);
      }
      const nextForm = { ...form, logoUrl: dataUrl };
      setForm(nextForm);
      const res = await apiJson<{ settings: SchoolSettings }>('/api/admin/settings', {
        method: 'PUT',
        token,
        body: nextForm,
      });
      onSaved(res.settings);
      notify('Logo sekolah disimpan permanen.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memproses logo.', 'error');
    }
  };

  const handleKopFile = async (file?: File) => {
    if (!file) return;
    try {
      let dataUrl = await compressImageFile(file, 1400, 0.85);
      if (dataUrl.length > 260000) {
        dataUrl = await compressImageFile(file, 1000, 0.72);
      }
      const nextForm: SchoolSettings = { ...form, kopSuratMode: 'gambar', kopSuratUrl: dataUrl };
      setForm(nextForm);
      const res = await apiJson<{ settings: SchoolSettings }>('/api/admin/settings', {
        method: 'PUT',
        token,
        body: nextForm,
      });
      onSaved(res.settings);
      notify('Gambar KOP Surat disimpan permanen.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memproses gambar KOP Surat.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiJson<{ settings: SchoolSettings }>('/api/admin/settings', {
        method: 'PUT',
        token,
        body: form,
      });
      onSaved(res.settings);
      notify('Semua pengaturan berhasil disimpan.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Pengaturan Sekolah, Logo, Kop Surat &amp; Ujian</h2>
        <p className="text-xs text-slate-500">
          Pisahkan pengaturan Logo Sekolah (header aplikasi &amp; kartu) dan KOP Surat Resmi (daftar hadir, berita acara &amp; laporan).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          {/* Card 1: Logo Sekolah */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-emerald-800">1. Logo Sekolah</h3>
            <p className="mb-3 text-[11px] text-slate-500">
              Ditampilkan pada Header Aplikasi, Halaman Login, Sidebar Admin, dan Kartu Peserta.
            </p>
            <div className="mb-4 flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
              {isSafeImageSrc(form.logoUrl) ? (
                <img
                  src={form.logoUrl}
                  alt="Preview Logo"
                  referrerPolicy="no-referrer"
                  className="h-24 w-24 rounded-xl border border-slate-200 bg-white object-contain p-1.5"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-xl bg-slate-200 text-xs text-slate-500">
                  Tidak ada logo
                </div>
              )}
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Upload File Logo (Otomatis Dikompresi)
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleLogoFile(e.target.files?.[0])}
                  className="w-full text-xs text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Atau URL Logo Sekolah</label>
                <input
                  value={form.logoUrl}
                  onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Card 2: KOP Surat Resmi (Terpisah dari Logo) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-emerald-800">2. KOP Surat Resmi (Cetak Dokumen)</h3>
            <p className="mb-3 text-[11px] text-slate-500">
              Digunakan pada Daftar Hadir, Berita Acara, dan Rekap Nilai. Bisa disusun dari teks identitas atau upload gambar banner KOP surat utuh.
            </p>

            <div className="mb-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, kopSuratMode: 'teks' }))}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  form.kopSuratMode !== 'gambar'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Teks + Logo Otomatis
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, kopSuratMode: 'gambar' }))}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  form.kopSuratMode === 'gambar'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gambar KOP Surat Utuh
              </button>
            </div>

            {form.kopSuratMode === 'gambar' && (
              <div className="mb-4 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Upload Gambar Banner KOP Surat (PNG/JPG)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleKopFile(e.target.files?.[0])}
                    className="w-full text-xs text-slate-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Atau URL Gambar KOP Surat
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={form.kopSuratUrl || ''}
                      onChange={(e) => setForm((p) => ({ ...p, kopSuratUrl: e.target.value }))}
                      placeholder="https://... atau hasil upload gambar banner"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    {form.kopSuratUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, kopSuratUrl: '' }))}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-slate-600">Pratinjau KOP Surat Cetak:</p>
              <div className="overflow-x-auto rounded border border-slate-200 bg-white p-3">
                <KopSuratBlock settings={form} />
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-emerald-800">Identitas &amp; Teks Kop Sekolah</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Yayasan</label>
                <input
                  value={form.namaYayasan}
                  onChange={(e) => setForm((p) => ({ ...p, namaYayasan: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Sekolah</label>
                <input
                  required
                  value={form.namaSekolah}
                  onChange={(e) => setForm((p) => ({ ...p, namaSekolah: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Wilayah / Sub-judul</label>
                <input
                  value={form.subJudulSekolah}
                  onChange={(e) => setForm((p) => ({ ...p, subJudulSekolah: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Alamat Lengkap</label>
                <input
                  value={form.alamatSekolah}
                  onChange={(e) => setForm((p) => ({ ...p, alamatSekolah: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Kontak / Email</label>
                <input
                  value={form.kontakSekolah}
                  onChange={(e) => setForm((p) => ({ ...p, kontakSekolah: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">NPSN</label>
                  <input
                    value={form.npsn}
                    onChange={(e) => setForm((p) => ({ ...p, npsn: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Akreditasi</label>
                  <input
                    value={form.akreditasi}
                    onChange={(e) => setForm((p) => ({ ...p, akreditasi: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Kota Surat</label>
                <input
                  value={form.kotaSurat}
                  onChange={(e) => setForm((p) => ({ ...p, kotaSurat: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Kepala Sekolah</label>
                <input
                  value={form.kepalaSekolah}
                  onChange={(e) => setForm((p) => ({ ...p, kepalaSekolah: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Proktor</label>
                <input
                  value={form.proktor}
                  onChange={(e) => setForm((p) => ({ ...p, proktor: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">NIP Proktor</label>
                <input
                  value={form.nipProktor}
                  onChange={(e) => setForm((p) => ({ ...p, nipProktor: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-emerald-800">Pengaturan Ujian &amp; Portal</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Judul Asesmen Aktif</label>
                <input
                  value={form.namaUjianAktif}
                  onChange={(e) => setForm((p) => ({ ...p, namaUjianAktif: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Tahun Ajaran</label>
                <input
                  value={form.tahunAjaran}
                  onChange={(e) => setForm((p) => ({ ...p, tahunAjaran: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Tampilkan Skor ke Siswa</label>
                <select
                  value={form.tampilkanSkorSiswa}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      tampilkanSkorSiswa: e.target.value === 'TIDAK' ? 'TIDAK' : 'YA',
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="YA">Ya (Tampilkan Jumlah Benar &amp; Nilai)</option>
                  <option value="TIDAK">Tidak (Hanya Status Tersimpan)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Batas Pelanggaran Fullscreen
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={form.maxPelanggaran}
                  onChange={(e) => setForm((p) => ({ ...p, maxPelanggaran: Number(e.target.value) || 3 }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Teks Pengumuman Dashboard
                </label>
                <input
                  value={form.teksMarquee}
                  onChange={(e) => setForm((p) => ({ ...p, teksMarquee: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Teks Footer Portal Siswa
                </label>
                <input
                  value={form.footerText}
                  onChange={(e) => setForm((p) => ({ ...p, footerText: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}</span>
              </button>
              <button
                type="button"
                onClick={() => setForm(settings)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Reset Form</span>
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
