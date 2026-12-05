import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  ImagePlus,
  Pencil,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { MasterMapel, Question, QuestionType } from '../../types.ts';
import { apiJson } from '../../utils/api.ts';
import { compressImageFile } from '../../utils/format.ts';
import { MathContent } from '../MathContent.tsx';

interface InputSoalViewProps {
  mapelList: MasterMapel[];
  editingQuestion: Question | null;
  token: string;
  onSaved: () => void;
  onCancelEdit: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

function extractOptionParts(raw: string): { text: string; imgSrc: string } {
  const s = String(raw || '').trim();
  if (!s) return { text: '', imgSrc: '' };
  const m = s.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (m) {
    return { text: s.replace(m[0], '').trim(), imgSrc: m[1].trim() };
  }
  return { text: s, imgSrc: '' };
}

export function InputSoalView({
  mapelList,
  editingQuestion,
  token,
  onSaved,
  onCancelEdit,
  notify,
}: InputSoalViewProps) {
  const [kelas, setKelas] = useState('7');
  const [mapel, setMapel] = useState('');
  const [tipe, setTipe] = useState<QuestionType>('PG');
  const [pertanyaan, setPertanyaan] = useState('');
  const [bobot, setBobot] = useState(1);

  const [opsiText, setOpsiText] = useState<Record<'A' | 'B' | 'C' | 'D', string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [opsiImg, setOpsiImg] = useState<Record<'A' | 'B' | 'C' | 'D', string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [kunciPG, setKunciPG] = useState('A');
  const [kunciKomplek, setKunciKomplek] = useState<string[]>([]);
  const [kunciUraian, setKunciUraian] = useState('');
  const [bsRows, setBsRows] = useState<Array<{ text: string; kunci: 'B' | 'S' }>>([
    { text: '', kunci: 'B' },
    { text: '', kunci: 'B' },
    { text: '', kunci: 'B' },
    { text: '', kunci: 'B' },
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editingQuestion) return;
    setKelas(editingQuestion.kelas || '7');
    setMapel(editingQuestion.mapel || '');
    setTipe(editingQuestion.tipe || 'PG');
    setPertanyaan(editingQuestion.pertanyaan || '');
    setBobot(editingQuestion.bobot || 1);

    if (editingQuestion.tipe === 'PG' || editingQuestion.tipe === 'PG_Komplek') {
      const pA = extractOptionParts(editingQuestion.opsiA);
      const pB = extractOptionParts(editingQuestion.opsiB);
      const pC = extractOptionParts(editingQuestion.opsiC);
      const pD = extractOptionParts(editingQuestion.opsiD);
      setOpsiText({ A: pA.text, B: pB.text, C: pC.text, D: pD.text });
      setOpsiImg({ A: pA.imgSrc, B: pB.imgSrc, C: pC.imgSrc, D: pD.imgSrc });
      if (editingQuestion.tipe === 'PG') {
        setKunciPG(editingQuestion.kunci || 'A');
      } else {
        setKunciKomplek(
          String(editingQuestion.kunci || '')
            .split(',')
            .map((x) => x.trim().toUpperCase())
            .filter(Boolean)
        );
      }
    } else if (editingQuestion.tipe === 'BS') {
      const rawList = [
        editingQuestion.opsiA,
        editingQuestion.opsiB,
        editingQuestion.opsiC,
        editingQuestion.opsiD,
      ];
      setBsRows(
        rawList.map((raw) => {
          const parts = String(raw || '').split('|');
          return {
            text: parts[0] || '',
            kunci: parts[1] === 'S' ? 'S' : 'B',
          };
        })
      );
    } else {
      setKunciUraian(editingQuestion.kunci || '');
    }
  }, [editingQuestion]);

  const handleReset = () => {
    setKelas('7');
    setMapel('');
    setTipe('PG');
    setPertanyaan('');
    setBobot(1);
    setOpsiText({ A: '', B: '', C: '', D: '' });
    setOpsiImg({ A: '', B: '', C: '', D: '' });
    setKunciPG('A');
    setKunciKomplek([]);
    setKunciUraian('');
    setBsRows([
      { text: '', kunci: 'B' },
      { text: '', kunci: 'B' },
      { text: '', kunci: 'B' },
      { text: '', kunci: 'B' },
    ]);
    onCancelEdit();
  };

  const handleQuestionImageUpload = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.8);
      setPertanyaan((prev) => `${prev}\n<img src="${dataUrl}" alt="Gambar soal" />`);
      notify('Gambar disisipkan ke pertanyaan.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat gambar.', 'error');
    }
  };

  const handleOptionImageUpload = async (opt: 'A' | 'B' | 'C' | 'D', file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 480, 0.78);
      setOpsiImg((prev) => ({ ...prev, [opt]: dataUrl }));
      notify(`Gambar opsi ${opt} dimuat.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat gambar.', 'error');
    }
  };

  const composeOption = (opt: 'A' | 'B' | 'C' | 'D') => {
    const t = opsiText[opt].trim();
    const img = opsiImg[opt];
    if (!img) return t;
    const tag = `<img src="${img}" alt="Opsi ${opt}" style="max-width:180px;height:auto;border-radius:6px;" />`;
    return t ? `${t} ${tag}` : tag;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pertanyaan.trim()) {
      notify('Isi pertanyaan tidak boleh kosong.', 'warning');
      return;
    }

    let opsiA = '';
    let opsiB = '';
    let opsiC = '';
    let opsiD = '';
    let kunci = '';

    if (tipe === 'PG' || tipe === 'PG_Komplek') {
      opsiA = composeOption('A');
      opsiB = composeOption('B');
      opsiC = composeOption('C');
      opsiD = composeOption('D');
      if (tipe === 'PG_Komplek') {
        if (kunciKomplek.length === 0) {
          notify('Pilih minimal 1 kunci jawaban untuk PG Kompleks.', 'warning');
          return;
        }
        kunci = kunciKomplek.join(',');
      } else {
        kunci = kunciPG.trim().toUpperCase();
      }
    } else if (tipe === 'BS') {
      kunci = 'BS_TABLE';
      opsiA = bsRows[0].text.trim() ? `${bsRows[0].text.trim()}|${bsRows[0].kunci}` : '';
      opsiB = bsRows[1].text.trim() ? `${bsRows[1].text.trim()}|${bsRows[1].kunci}` : '';
      opsiC = bsRows[2].text.trim() ? `${bsRows[2].text.trim()}|${bsRows[2].kunci}` : '';
      opsiD = bsRows[3].text.trim() ? `${bsRows[3].text.trim()}|${bsRows[3].kunci}` : '';
    } else {
      kunci = kunciUraian.trim();
    }

    setSaving(true);
    try {
      await apiJson('/api/admin/questions', {
        method: 'POST',
        token,
        body: {
          id: editingQuestion?.id,
          kelas,
          mapel,
          tipe,
          pertanyaan,
          opsiA,
          opsiB,
          opsiC,
          opsiD,
          kunci,
          bobot,
        },
      });
      notify(editingQuestion ? 'Soal diperbarui.' : 'Soal baru disimpan.', 'success');
      handleReset();
      onSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan soal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          {editingQuestion ? 'Edit Soal Bank Soal' : 'Input Soal Manual'}
        </h2>
        <p className="text-xs text-slate-500">
          Mendukung format HTML dasar, upload gambar terkompresi, dan rumus LaTeX ($...$ atau $$...$$).
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Jenjang Kelas</label>
            <select
              required
              value={kelas}
              onChange={(e) => setKelas(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
            >
              <option value="7">Kelas 7</option>
              <option value="8">Kelas 8</option>
              <option value="9">Kelas 9</option>
              <option value="SEMUA">Semua Kelas (Umum)</option>
            </select>
          </div>

          <div>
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

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Tipe Soal</label>
            <select
              value={tipe}
              onChange={(e) => setTipe(e.target.value as QuestionType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
            >
              <option value="PG">Pilihan Ganda</option>
              <option value="PG_Komplek">Pilihan Ganda Kompleks</option>
              <option value="BS">Benar / Salah</option>
              <option value="Uraian Singkat">Uraian Singkat</option>
            </select>
          </div>
        </div>

        {/* Question Editor + Live Preview */}
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700">Pertanyaan / Stimulus</label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPertanyaan((p) => `${p} <b>tebal</b>`)}
                className="rounded border border-slate-200 px-2 py-0.5 text-xs font-bold hover:bg-slate-50"
              >
                B
              </button>
              <button
                type="button"
                onClick={() => setPertanyaan((p) => `${p} <i>miring</i>`)}
                className="rounded border border-slate-200 px-2 py-0.5 text-xs italic hover:bg-slate-50"
              >
                I
              </button>
              <button
                type="button"
                onClick={() => setPertanyaan((p) => `${p} <sub>2</sub>`)}
                className="rounded border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50"
                title="Subscript"
              >
                X₂
              </button>
              <button
                type="button"
                onClick={() => setPertanyaan((p) => `${p} <sup>2</sup>`)}
                className="rounded border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50"
                title="Superscript"
              >
                X²
              </button>
              <button
                type="button"
                onClick={() =>
                  setPertanyaan((p) => `${p}\n<div dir="rtl" class="arabic-text">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</div>`)
                }
                className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                title="Sisipkan blok teks Arab (RTL)"
              >
                عربي (Arab)
              </button>
              <button
                type="button"
                onClick={() => setPertanyaan((p) => `${p} $\\frac{a}{b}$`)}
                className="rounded border border-slate-200 px-2 py-0.5 font-mono-num text-xs hover:bg-slate-50"
              >
                LaTeX
              </button>
              <button
                type="button"
                onClick={() => setPertanyaan((p) => `${p}\n$$\\int_a^b f(x)\\,dx$$`)}
                className="rounded border border-slate-200 px-2 py-0.5 font-mono-num text-xs hover:bg-slate-50"
                title="Rumus Matematika Blok"
              >
                $$...$$
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Sisipkan Gambar</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleQuestionImageUpload(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <textarea
              rows={5}
              required
              value={pertanyaan}
              onChange={(e) => setPertanyaan(e.target.value)}
              placeholder="Tulis pertanyaan di sini... Contoh rumus: Hitunglah nilai $\sqrt{144} + 2^3$"
              className="w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-emerald-600"
            />
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="mb-1 text-xs font-semibold text-slate-400">Pratinjau Tampilan Siswa</p>
              {pertanyaan.trim() ? (
                <MathContent content={pertanyaan} />
              ) : (
                <p className="text-xs text-slate-400">Pratinjau soal akan tampil di sini...</p>
              )}
            </div>
          </div>
        </div>

        {/* Options by Question Type */}
        {(tipe === 'PG' || tipe === 'PG_Komplek') && (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">Pilihan Jawaban</label>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                <div key={opt} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-slate-100 text-xs font-bold text-slate-800">
                      {opt}
                    </span>
                    <input
                      required={opt === 'A' || opt === 'B'}
                      value={opsiText[opt]}
                      onChange={(e) =>
                        setOpsiText((prev) => ({ ...prev, [opt]: e.target.value }))
                      }
                      placeholder={`Teks opsi ${opt}`}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-600"
                    />
                    <label
                      title={`Upload gambar opsi ${opt}`}
                      className="cursor-pointer rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <ImagePlus className="h-4 w-4" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleOptionImageUpload(opt, e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  {opsiImg[opt] && (
                    <div className="mt-2 flex items-center gap-2">
                      <img
                        src={opsiImg[opt]}
                        alt={`Opsi ${opt}`}
                        className="h-14 rounded border border-slate-200 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setOpsiImg((prev) => ({ ...prev, [opt]: '' }))}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Hapus gambar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {tipe === 'PG' ? (
              <div className="max-w-xs">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kunci Jawaban (A/B/C/D)
                </label>
                <select
                  value={kunciPG}
                  onChange={(e) => setKunciPG(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-emerald-600"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Centang Semua Kunci Benar
                </label>
                <div className="flex flex-wrap gap-4">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                    <label key={opt} className="inline-flex items-center gap-2 text-sm font-semibold">
                      <input
                        type="checkbox"
                        checked={kunciKomplek.includes(opt)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setKunciKomplek((prev) => [...prev, opt]);
                          } else {
                            setKunciKomplek((prev) => prev.filter((x) => x !== opt));
                          }
                        }}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span>Opsi {opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tipe === 'BS' && (
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              Pernyataan Benar / Salah
            </label>
            <div className="space-y-2">
              {bsRows.map((row, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <span className="w-6 text-center text-xs font-bold text-slate-500">
                    {idx + 1}.
                  </span>
                  <input
                    required={idx === 0}
                    value={row.text}
                    onChange={(e) =>
                      setBsRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, text: e.target.value } : r))
                      )
                    }
                    placeholder={`Pernyataan ${idx + 1}`}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                  <select
                    value={row.kunci}
                    onChange={(e) =>
                      setBsRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, kunci: e.target.value === 'S' ? 'S' : 'B' } : r
                        )
                      )
                    }
                    className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium"
                  >
                    <option value="B">Benar</option>
                    <option value="S">Salah</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {tipe === 'Uraian Singkat' && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pedoman / Kunci Jawaban Singkat (pisahkan alternatif dengan ;)
            </label>
            <input
              required
              value={kunciUraian}
              onChange={(e) => setKunciUraian(e.target.value)}
              placeholder="Contoh: Soekarno; Ir. Soekarno"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
            />
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="w-32">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Bobot Soal</label>
            <input
              type="number"
              min={1}
              required
              value={bobot}
              onChange={(e) => setBobot(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Soal'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

interface GeneratedDraft {
  kelas: string;
  mapel: string;
  tipe: QuestionType;
  pertanyaan: string;
  opsiA: string;
  opsiB: string;
  opsiC: string;
  opsiD: string;
  kunci: string;
  bobot: number;
}

interface ExactDocumentResponse {
  filename: string;
  format: string;
  rawText: string;
  rawHtml: string;
  questions: GeneratedDraft[];
}

interface GenAiViewProps {
  mapelList: MasterMapel[];
  token: string;
  onSavedBatch: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

export function GenAiView({
  mapelList,
  token,
  onSavedBatch,
  notify,
  confirmAction,
}: GenAiViewProps) {
  const [activeMode, setActiveMode] = useState<'manual' | 'document'>('manual');

  // Manual AI form
  const [mKelas, setMKelas] = useState('7');
  const [mMapel, setMMapel] = useState('');
  const [mTopik, setMTopik] = useState('');
  const [mJumlah, setMJumlah] = useState(10);
  const [mTipe, setMTipe] = useState('PG');
  const [mKesulitan, setMKesulitan] = useState('Campuran');
  const [mInstruksi, setMInstruksi] = useState('');

  // Exact Document Import form (Tanpa AI)
  const [dKelas, setDKelas] = useState('7');
  const [dMapel, setDMapel] = useState('');
  const [dTipe, setDTipe] = useState<QuestionType>('PG');
  const [docFile, setDocFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedDoc, setParsedDoc] = useState<ExactDocumentResponse | null>(null);
  const [showRawDoc, setShowRawDoc] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);

  const [generating, setGenerating] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [drafts, setDrafts] = useState<GeneratedDraft[]>([]);

  const handleGenerateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await apiJson<{ soal: GeneratedDraft[] }>('/api/admin/ai/generate', {
        method: 'POST',
        token,
        body: {
          kelas: mKelas,
          mapel: mMapel,
          topik: mTopik,
          jumlah: mJumlah,
          tipe: mTipe,
          kesulitan: mKesulitan,
          instruksi: mInstruksi,
        },
      });
      setParsedDoc(null);
      setShowRawDoc(false);
      setEditingIdx(null);
      setDrafts(res.soal || []);
      notify(`Berhasil membuat ${res.soal?.length || 0} soal dengan Gemini.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat soal AI.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleParseDocumentExact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      notify('Pilih dokumen atau gambar soal terlebih dahulu.', 'warning');
      return;
    }
    if (!dMapel) {
      notify('Pilih mata pelajaran target terlebih dahulu.', 'warning');
      return;
    }
    setGenerating(true);
    try {
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('kelas', dKelas);
      fd.append('mapel', dMapel);
      fd.append('tipe', dTipe);

      const res = await apiJson<ExactDocumentResponse>('/api/admin/documents/parse', {
        method: 'POST',
        token,
        body: fd,
      });
      setParsedDoc(res);
      setDrafts(res.questions || []);
      setEditingIdx(null);
      setShowRawDoc((res.questions || []).length === 0);
      notify(
        `Dokumen ${res.format} terbaca utuh 100% sesuai asli (Tanpa AI): ${res.questions?.length || 0} butir soal terdeteksi.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membaca dokumen.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleUseWholeDocAsQuestion = () => {
    if (!parsedDoc) return;
    const content = (parsedDoc.rawHtml || parsedDoc.rawText || '').trim();
    if (!content) return;
    setDrafts([
      {
        kelas: dKelas,
        mapel: dMapel,
        tipe: dTipe,
        pertanyaan: content,
        opsiA: '',
        opsiB: '',
        opsiC: '',
        opsiD: '',
        kunci: '',
        bobot: 1,
      },
    ]);
    notify('Isi dokumen utuh ditambahkan sebagai 1 butir soal.', 'info');
  };

  const handleSaveBatch = async () => {
    if (!drafts.length) return;
    if (!(await confirmAction(`Simpan ${drafts.length} soal ini ke Bank Soal?`))) return;
    setSavingBatch(true);
    try {
      const res = await apiJson<{ saved: number }>('/api/admin/questions/batch', {
        method: 'POST',
        token,
        body: { soal: drafts },
      });
      notify(`${res.saved} soal berhasil disimpan ke Bank Soal.`, 'success');
      setDrafts([]);
      setParsedDoc(null);
      setDocFile(null);
      setShowRawDoc(false);
      setEditingIdx(null);
      onSavedBatch();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan batch soal.', 'error');
    } finally {
      setSavingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Generator Soal AI &amp; Impor Dokumen</h2>
          <p className="text-xs text-slate-500">
            Susun soal otomatis berbasis topik dengan Gemini atau unggah dokumen soal (membaca 100% isi asli dokumen tanpa AI).
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveMode('manual')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeMode === 'manual'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Input Topik Manual
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('document')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeMode === 'document'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Dari Dokumen Materi
          </button>
        </div>
      </div>

      {activeMode === 'manual' ? (
        <form
          onSubmit={handleGenerateManual}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Kelas</label>
              <select
                value={mKelas}
                onChange={(e) => setMKelas(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="7">Kelas 7</option>
                <option value="8">Kelas 8</option>
                <option value="9">Kelas 9</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Mata Pelajaran</label>
              <select
                required
                value={mMapel}
                onChange={(e) => setMMapel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
              <label className="mb-1 block text-xs font-semibold text-slate-700">Materi / Topik</label>
              <input
                required
                value={mTopik}
                onChange={(e) => setMTopik(e.target.value)}
                placeholder="Contoh: Berpikir Komputasional — 4 Pilar"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Jumlah Soal (1–50)</label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={mJumlah}
                onChange={(e) => setMJumlah(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Jenis Soal</label>
              <select
                value={mTipe}
                onChange={(e) => setMTipe(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="PG">Pilihan Ganda</option>
                <option value="PG_Komplek">Pilihan Ganda Kompleks</option>
                <option value="BS">Benar / Salah</option>
                <option value="Uraian Singkat">Uraian Singkat</option>
                <option value="Campuran">Campuran</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Kesulitan</label>
              <select
                value={mKesulitan}
                onChange={(e) => setMKesulitan(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option>Mudah</option>
                <option>Sedang</option>
                <option>Sulit</option>
                <option>Campuran</option>
                <option>HOTS</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Instruksi Tambahan (opsional)
            </label>
            <textarea
              rows={2}
              value={mInstruksi}
              onChange={(e) => setMInstruksi(e.target.value)}
              placeholder="Contoh: Sertakan soal cerita kontekstual atau rumus matematika..."
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>{generating ? 'Sedang Menyusun Soal...' : 'Buat Soal dengan Gemini'}</span>
          </button>
        </form>
      ) : (
        <form
          onSubmit={handleParseDocumentExact}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-900">
            <b>Pembaca Dokumen Langsung (Tanpa AI):</b> Seluruh teks, soal bergambar, tabel, tulisan Arab berharakat, dan rumus matematika direkam langsung <b>100% sama persis sesuai isi dokumen asli</b> secara cepat dan akurat.
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Jenjang Kelas</label>
              <select
                value={dKelas}
                onChange={(e) => setDKelas(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="7">Kelas 7</option>
                <option value="8">Kelas 8</option>
                <option value="9">Kelas 9</option>
                <option value="SEMUA">Semua Kelas (Umum)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Mata Pelajaran</label>
              <select
                required
                value={dMapel}
                onChange={(e) => setDMapel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">-- Pilih Mata Pelajaran --</option>
                {mapelList.map((m) => (
                  <option key={m.id} value={m.namaMapel}>
                    {m.namaMapel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Tipe Soal Bawaan</label>
              <select
                value={dTipe}
                onChange={(e) => setDTipe(e.target.value as QuestionType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="PG">Pilihan Ganda</option>
                <option value="PG_Komplek">Pilihan Ganda Kompleks</option>
                <option value="BS">Benar / Salah</option>
                <option value="Uraian Singkat">Uraian Singkat</option>
              </select>
            </div>
          </div>

          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) setDocFile(f);
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 p-7 text-center transition-colors hover:bg-emerald-50"
          >
            <UploadCloud className="mb-2 h-8 w-8 text-emerald-700" />
            <p className="text-sm font-semibold text-slate-800">
              {docFile
                ? `File dipilih: ${docFile.name}`
                : 'Seret & lepaskan dokumen soal di sini, atau klik untuk memilih'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              DOCX &amp; PDF (gambar, tabel, persamaan Word &amp; Arab), kode Apps Script (&lt;img&gt;/&lt;table&gt;/Drive/base64), HTML, TXT, MD, CSV/TSV, JSON/JS, RTF, ODT, &amp; Gambar · Maks 15 MB
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.pdf,.rtf,.odt,.html,.htm,.xhtml,.txt,.md,.csv,.tsv,.json,.js,.xml,.png,.jpg,.jpeg,.webp,.gif,.bmp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setDocFile(f);
              }}
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 leading-relaxed">
            <b>Panduan Format Dokumen:</b> Mendukung penomoran otomatis Word/manual (<code>1.</code>, <code>2.</code>, Arab <code>١.</code>), pilihan <code>A.</code>–<code>D.</code> (daftar maupun tabel), tabel stimulus &amp; tabel Benar/Salah, soal bergambar (DOCX/PDF/kode <code>&lt;img&gt;</code>, <code>[IMG]</code>, base64, atau tautan Google Drive), serta <code>Kunci: A</code> atau bagian <code>KUNCI JAWABAN</code>.
          </div>

          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <FileUp className="h-4 w-4" />
            <span>{generating ? 'Membaca Dokumen Utuh...' : 'Baca Dokumen Utuh (100% Asli)'}</span>
          </button>
        </form>
      )}

      {/* Verbatim Document Summary & Viewer */}
      {activeMode === 'document' && parsedDoc && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {parsedDoc.filename} ({parsedDoc.format})
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {drafts.length} butir soal terstruktur · {parsedDoc.rawText.length.toLocaleString('id-ID')} karakter terbaca
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowRawDoc((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showRawDoc ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showRawDoc ? 'Sembunyikan Isi Dokumen Utuh' : 'Lihat Isi Dokumen Utuh'}</span>
              </button>
              {drafts.length === 0 && (parsedDoc.rawHtml || parsedDoc.rawText) && (
                <button
                  type="button"
                  onClick={handleUseWholeDocAsQuestion}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Jadikan 1 Butir Soal dari Isi Dokumen</span>
                </button>
              )}
            </div>
          </div>

          {showRawDoc && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Tampilan Isi Dokumen Utuh (100% Sesuai Asli)
                </h3>
                <span className="text-[11px] text-slate-500">Tanpa perubahan AI</span>
              </div>
              <div className="max-h-[480px] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-800">
                <MathContent content={parsedDoc.rawHtml || parsedDoc.rawText} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Preview List */}
      {drafts.length > 0 && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Pratinjau Hasil ({drafts.length} soal)
              </h3>
              <p className="text-xs text-slate-500">
                Periksa teks, gambar, kunci, dan bobot sebelum menyimpan ke Bank Soal.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (await confirmAction('Buang seluruh pratinjau soal ini?', true)) setDrafts([]);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>Buang</span>
              </button>
              <button
                type="button"
                disabled={savingBatch}
                onClick={handleSaveBatch}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingBatch ? 'Menyimpan...' : `Simpan Semua (${drafts.length} Soal)`}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {drafts.map((q, idx) => {
              const isEditing = editingIdx === idx;
              return (
                <div key={idx} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-800">
                      Soal {idx + 1} · {q.tipe}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingIdx(isEditing ? null : idx)}
                        className="inline-flex items-center gap-1 rounded border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>{isEditing ? 'Selesai Edit' : 'Edit Teks'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                        title="Hapus soal ini"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="mb-3 space-y-2">
                      <textarea
                        rows={4}
                        value={q.pertanyaan}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, pertanyaan: e.target.value } : item
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
                      />
                      {(q.tipe === 'PG' || q.tipe === 'PG_Komplek') && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                            <input
                              key={opt}
                              value={q[`opsi${opt}`]}
                              onChange={(e) =>
                                setDrafts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, [`opsi${opt}`]: e.target.value } : item
                                  )
                                )
                              }
                              placeholder={`Opsi ${opt}`}
                              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          ))}
                        </div>
                      )}
                      {q.tipe === 'BS' && (
                        <div className="space-y-1.5">
                          {(['A', 'B', 'C', 'D'] as const).map((opt, rIdx) => {
                            const raw = q[`opsi${opt}`] || '';
                            const lastPipe = raw.lastIndexOf('|');
                            const stmtText = lastPipe !== -1 ? raw.slice(0, lastPipe) : raw;
                            const flag =
                              lastPipe !== -1 && raw.slice(lastPipe + 1).trim().toUpperCase() === 'S'
                                ? 'S'
                                : 'B';
                            const updateBsRow = (nextStmt: string, nextFlag: 'B' | 'S') => {
                              const nextVal = nextStmt.trim() ? `${nextStmt}|${nextFlag}` : '';
                              setDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, [`opsi${opt}`]: nextVal } : item
                                )
                              );
                            };
                            return (
                              <div key={opt} className="flex items-center gap-2">
                                <span className="w-5 text-xs font-semibold text-slate-500">
                                  {rIdx + 1}.
                                </span>
                                <input
                                  value={stmtText}
                                  onChange={(e) => updateBsRow(e.target.value, flag)}
                                  placeholder={`Pernyataan ${rIdx + 1}`}
                                  className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                />
                                <select
                                  value={flag}
                                  onChange={(e) =>
                                    updateBsRow(stmtText, e.target.value === 'S' ? 'S' : 'B')
                                  }
                                  className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
                                >
                                  <option value="B">Benar</option>
                                  <option value="S">Salah</option>
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <MathContent content={q.pertanyaan} className="mb-3 text-sm text-slate-800" />
                      {(q.tipe === 'PG' || q.tipe === 'PG_Komplek') && (
                        <div className="mb-3 grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
                          {(['A', 'B', 'C', 'D'] as const).map((opt) =>
                            q[`opsi${opt}`] ? (
                              <div key={opt} className="flex gap-1.5 rounded bg-slate-50 px-2.5 py-1.5">
                                <span className="font-bold shrink-0">{opt}.</span>
                                <MathContent content={q[`opsi${opt}`]} className="min-w-0 flex-1" />
                              </div>
                            ) : null
                          )}
                        </div>
                      )}
                      {q.tipe === 'BS' && (
                        <div className="mb-3 overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
                              <tr>
                                <th className="w-10 px-2.5 py-1.5 text-center">No</th>
                                <th className="px-2.5 py-1.5">Pernyataan</th>
                                <th className="w-24 px-2.5 py-1.5 text-center">Kunci</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(['A', 'B', 'C', 'D'] as const).map((opt, rIdx) => {
                                const raw = q[`opsi${opt}`];
                                if (!String(raw || '').trim()) return null;
                                const lastPipe = raw.lastIndexOf('|');
                                const stmtText = lastPipe !== -1 ? raw.slice(0, lastPipe) : raw;
                                const isFalse =
                                  lastPipe !== -1 &&
                                  raw.slice(lastPipe + 1).trim().toUpperCase().startsWith('S');
                                return (
                                  <tr key={opt}>
                                    <td className="px-2.5 py-1.5 text-center font-semibold text-slate-500 tabular-nums">
                                      {rIdx + 1}
                                    </td>
                                    <td className="px-2.5 py-1.5 text-slate-800">
                                      <MathContent content={stmtText} />
                                    </td>
                                    <td className="px-2.5 py-1.5 text-center">
                                      <span
                                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                                          isFalse
                                            ? 'bg-rose-50 text-rose-700'
                                            : 'bg-emerald-50 text-emerald-700'
                                        }`}
                                      >
                                        {isFalse ? 'Salah' : 'Benar'}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <div className="w-40">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">Tipe</label>
                      <select
                        value={q.tipe}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, tipe: e.target.value as QuestionType } : item
                            )
                          )
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="PG">PG</option>
                        <option value="PG_Komplek">PG Kompleks</option>
                        <option value="BS">Benar/Salah</option>
                        <option value="Uraian Singkat">Uraian Singkat</option>
                      </select>
                    </div>
                    <div className="flex-1 min-w-[160px]">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">Kunci Jawaban</label>
                      <input
                        value={q.kunci}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, kunci: e.target.value } : item))
                          )
                        }
                        placeholder="Contoh: A atau A,C"
                        className="w-full rounded border border-slate-300 px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div className="w-24">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">Bobot</label>
                      <input
                        type="number"
                        min={1}
                        value={q.bobot}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, bobot: Number(e.target.value) || 1 } : item
                            )
                          )
                        }
                        className="w-full rounded border border-slate-300 px-2.5 py-1 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}


interface BankSoalViewProps {
  questions: Question[];
  mapelList: MasterMapel[];
  token: string;
  onEditQuestion: (q: Question) => void;
  onRefresh: () => void;
  notify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  confirmAction: (msg: string, danger?: boolean) => Promise<boolean>;
}

export function BankSoalView({
  questions,
  mapelList,
  token,
  onEditQuestion,
  onRefresh,
  notify,
  confirmAction,
}: BankSoalViewProps) {
  const [filterKelas, setFilterKelas] = useState('');
  const [filterMapel, setFilterMapel] = useState('');
  const [filterSearch, setFilterSearch] = useState('');

  const summaryCards = useMemo(() => {
    const map = new Map<string, { kelas: string; mapel: string; count: number }>();
    for (const q of questions) {
      const k = q.kelas || 'SEMUA';
      const m = q.mapel || 'Umum';
      const key = `${k}::${m}`;
      const cur = map.get(key);
      if (cur) cur.count++;
      else map.set(key, { kelas: k, mapel: m, count: 1 });
    }
    return [...map.values()];
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const search = filterSearch.trim().toLowerCase();
    return questions.filter(
      (q) =>
        (!filterKelas || q.kelas === filterKelas) &&
        (!filterMapel || q.mapel === filterMapel) &&
        (!search ||
          q.pertanyaan.toLowerCase().includes(search) ||
          q.mapel.toLowerCase().includes(search))
    );
  }, [questions, filterKelas, filterMapel, filterSearch]);

  const handleDelete = async (id: number) => {
    if (!(await confirmAction('Hapus soal ini dari Bank Soal?', true))) return;
    try {
      await apiJson(`/api/admin/questions/${id}`, { method: 'DELETE', token });
      notify('Soal dihapus.', 'success');
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus soal.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Kumpulan Bank Soal</h2>
        <p className="text-xs text-slate-500">
          Klik kartu mata pelajaran atau gunakan pencarian &amp; filter untuk mengedit atau menghapus butir soal.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <input
          value={filterSearch}
          onChange={(e) => setFilterSearch(e.target.value)}
          placeholder="Cari teks soal..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
        />

        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">Semua Kelas</option>
          <option value="7">Kelas 7</option>
          <option value="8">Kelas 8</option>
          <option value="9">Kelas 9</option>
          <option value="SEMUA">Soal Umum</option>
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
          onClick={() => {
            setFilterKelas('');
            setFilterMapel('');
            setFilterSearch('');
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Reset Filter
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Bank soal masih kosong. Tambahkan soal melalui Input Soal Manual atau Generator Soal AI (Dari Dokumen Materi / Topik Manual).
          </div>
        ) : (
          summaryCards.map((c) => {
            const active = filterKelas === c.kelas && filterMapel === c.mapel;
            return (
              <button
                key={`${c.kelas}-${c.mapel}`}
                type="button"
                onClick={() => {
                  if (active) {
                    setFilterKelas('');
                    setFilterMapel('');
                  } else {
                    setFilterKelas(c.kelas);
                    setFilterMapel(c.mapel);
                  }
                }}
                className={`rounded-xl border p-4 text-left transition-all hover:border-emerald-400 hover:shadow-sm ${
                  active ? 'border-emerald-600 bg-emerald-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <p className="text-xs text-slate-500">Kelas {c.kelas}</p>
                <p className="mt-0.5 truncate text-sm font-bold text-emerald-800">{c.mapel}</p>
                <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums font-mono-num">
                  {c.count} <span className="text-xs font-normal text-slate-500">soal</span>
                </p>
              </button>
            );
          })
        )}
      </div>

      {/* Question Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-emerald-800">
            Daftar Soal · {filterKelas ? `Kelas ${filterKelas}` : 'Semua Kelas'} ·{' '}
            {filterMapel || 'Semua Mata Pelajaran'} ({filteredQuestions.length} butir)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-3">Kelas</th>
                <th className="px-3 py-3">Mapel</th>
                <th className="px-3 py-3">Tipe</th>
                <th className="px-3 py-3">Pertanyaan</th>
                <th className="px-3 py-3">Kunci</th>
                <th className="px-3 py-3 text-center">Bobot</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredQuestions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    Tidak ada soal pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredQuestions.map((q) => (
                  <tr key={q.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-3 py-3 font-medium">{q.kelas}</td>
                    <td className="px-3 py-3 text-xs font-medium text-slate-700">{q.mapel}</td>
                    <td className="px-3 py-3 text-xs font-semibold text-slate-700">{q.tipe}</td>
                    <td className="px-3 py-3 max-w-md">
                      <div className="max-h-36 overflow-y-auto">
                        <MathContent content={q.pertanyaan} />
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono-num text-xs font-semibold text-emerald-800">
                      {q.kunci}
                    </td>
                    <td className="px-3 py-3 text-center tabular-nums">{q.bobot}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onEditQuestion(q)}
                        className="mr-1 rounded-lg border border-amber-200 p-1.5 text-amber-700 hover:bg-amber-50"
                        title="Edit Soal"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(q.id)}
                        className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                        title="Hapus Soal"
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
