import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  DashboardSummary,
  ExamResult,
  ExamSchedule,
  MasterGuru,
  MasterKelas,
  MasterMapel,
  MasterSiswa,
  MonitoringSession,
  PublicExamItem,
  Question,
  QuestionType,
  SchoolSettings,
  StudentQuestion,
} from '../types.ts';

function resolveWritableDataDir(): string {
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV) {
    const tmpDir = path.join(os.tmpdir(), 'cbt_alfalah_data');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    return tmpDir;
  }
  const localDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'cbt_alfalah_data');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    return tmpDir;
  }
}

const DATA_DIR = resolveWritableDataDir();
const DB_PATH = path.join(DATA_DIR, 'cbt_alfalah.db');
const db = new Database(DB_PATH);

try {
  db.pragma('journal_mode = WAL');
} catch {
  // Fallback when filesystem does not support WAL shared memory
}
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -64000');
db.pragma('temp_store = MEMORY');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS admin_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    mapel TEXT NOT NULL,
    kelas TEXT NOT NULL,
    durasi INTEGER NOT NULL DEFAULT 90,
    token TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'NONAKTIF',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kelas TEXT NOT NULL,
    mapel TEXT NOT NULL,
    tipe TEXT NOT NULL,
    pertanyaan TEXT NOT NULL,
    opsi_a TEXT NOT NULL DEFAULT '',
    opsi_b TEXT NOT NULL DEFAULT '',
    opsi_c TEXT NOT NULL DEFAULT '',
    opsi_d TEXT NOT NULL DEFAULT '',
    kunci TEXT NOT NULL DEFAULT '',
    bobot REAL NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS monitoring (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT UNIQUE NOT NULL,
    nama TEXT NOT NULL,
    kelas TEXT NOT NULL,
    mapel TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'SEDANG UJIAN',
    terjawab INTEGER NOT NULL DEFAULT 0,
    total_soal INTEGER NOT NULL DEFAULT 0,
    pelanggaran INTEGER NOT NULL DEFAULT 0,
    command TEXT NOT NULL DEFAULT '',
    login_time TEXT NOT NULL,
    last_active_ms INTEGER NOT NULL,
    last_active_text TEXT NOT NULL,
    keterangan TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    nama TEXT NOT NULL,
    kelas TEXT NOT NULL,
    mapel TEXT NOT NULL,
    nilai REAL NOT NULL,
    jumlah_benar REAL NOT NULL,
    total_soal INTEGER NOT NULL,
    pelanggaran INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS master_mapel (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kode TEXT NOT NULL DEFAULT '',
    nama_mapel TEXT NOT NULL,
    kelompok TEXT NOT NULL DEFAULT 'Umum',
    kkm INTEGER NOT NULL DEFAULT 75,
    guru_pengampu TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS master_guru (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nip TEXT NOT NULL DEFAULT '-',
    nama TEXT NOT NULL,
    jabatan TEXT NOT NULL DEFAULT 'Guru Mapel',
    mapel TEXT NOT NULL DEFAULT '',
    no_hp TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS master_siswa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nis TEXT NOT NULL DEFAULT '',
    no_peserta TEXT NOT NULL DEFAULT '',
    nama TEXT NOT NULL,
    jk TEXT NOT NULL DEFAULT 'L',
    kelas TEXT NOT NULL,
    ruang TEXT NOT NULL DEFAULT 'Ruang 1',
    sesi TEXT NOT NULL DEFAULT 'Sesi 1'
  );

  CREATE TABLE IF NOT EXISTS master_kelas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_kelas TEXT NOT NULL UNIQUE,
    tingkat TEXT NOT NULL,
    wali_kelas TEXT NOT NULL DEFAULT '',
    ruang TEXT NOT NULL DEFAULT 'Ruang 1',
    kapasitas INTEGER NOT NULL DEFAULT 32
  );

  CREATE INDEX IF NOT EXISTS idx_exams_kelas_status ON exams(kelas, status);
  CREATE INDEX IF NOT EXISTS idx_questions_mapel_kelas ON questions(mapel, kelas);
  CREATE INDEX IF NOT EXISTS idx_results_lookup ON results(nama, kelas, mapel);
  CREATE INDEX IF NOT EXISTS idx_monitoring_status ON monitoring(status);
  CREATE INDEX IF NOT EXISTS idx_siswa_kelas ON master_siswa(kelas);
`);

export const DEFAULT_SETTINGS: SchoolSettings = {
  logoUrl: '/src/assets/images/school_emblem_logo_1796399694258.jpg',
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
  teksMarquee: 'Selamat datang di Portal Admin SMP AL FALAH Karangharjo, Silo, Jember. Kelola ujian, monitoring peserta, bank soal, pusat cetak, dan rekap nilai secara terintegrasi.',
  footerText: '@2026-SMP AL FALAH - Silo | by : OPS SMPA',
  tampilkanSkorSiswa: 'YA',
  maxPelanggaran: 3,
};

const DEFAULT_MAPEL: Array<{ kode: string; namaMapel: string; kelompok: string }> = [
  { kode: 'MP-01', namaMapel: 'Pendidikan Agama dan Budi Pekerti', kelompok: 'Wajib' },
  { kode: 'MP-02', namaMapel: 'Pendidikan Pancasila dan Kewarganegaraan', kelompok: 'Wajib' },
  { kode: 'MP-03', namaMapel: 'Bahasa Indonesia', kelompok: 'Wajib' },
  { kode: 'MP-04', namaMapel: 'Bahasa Inggris', kelompok: 'Wajib' },
  { kode: 'MP-05', namaMapel: 'Matematika', kelompok: 'Wajib' },
  { kode: 'MP-06', namaMapel: 'Ilmu Pengetahuan Alam', kelompok: 'Wajib' },
  { kode: 'MP-07', namaMapel: 'Ilmu Pengetahuan Sosial', kelompok: 'Wajib' },
  { kode: 'MP-08', namaMapel: 'Seni Budaya', kelompok: 'Wajib' },
  { kode: 'MP-09', namaMapel: 'Pendidikan Jasmani, Olahraga dan Kesehatan', kelompok: 'Wajib' },
  { kode: 'MP-10', namaMapel: 'Prakarya', kelompok: 'Wajib' },
  { kode: 'MP-11', namaMapel: 'Bahasa Arab', kelompok: 'Keagamaan' },
  { kode: 'MP-12', namaMapel: "Ahlu Sunnah Waljama'ah", kelompok: 'Keagamaan' },
  { kode: 'MP-13', namaMapel: 'Bahasa Daerah - Madura', kelompok: 'Muatan Lokal' },
  { kode: 'MP-14', namaMapel: 'Informatika', kelompok: 'Wajib' },
  { kode: 'MP-15', namaMapel: "Baca Tulis Al-Qur'an (inklud ke THQ)", kelompok: 'Keagamaan' },
  { kode: 'MP-16', namaMapel: "Tahfidz Qur'an", kelompok: 'Keagamaan' },
];

const DEFAULT_KELAS = ['7A', '7B', '7C', '7D', '8A', '8B', '8C', '8D', '9A', '9B', '9C', '9D'];

function seedInitialDefaults(): void {
  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM settings').get() as { c: number }).c;
  if (settingsCount === 0) {
    const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    const tx = db.transaction((entries: Array<[string, string]>) => {
      for (const [k, v] of entries) insertSetting.run(k, v);
    });
    tx(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, String(v)]));
  }

  const mapelCount = (db.prepare('SELECT COUNT(*) as c FROM master_mapel').get() as { c: number }).c;
  if (mapelCount === 0) {
    const insertMapel = db.prepare(
      'INSERT INTO master_mapel (kode, nama_mapel, kelompok, kkm, guru_pengampu) VALUES (?, ?, ?, 75, ?)'
    );
    const tx = db.transaction(() => {
      for (const m of DEFAULT_MAPEL) insertMapel.run(m.kode, m.namaMapel, m.kelompok, '');
    });
    tx();
  }

  const kelasCount = (db.prepare('SELECT COUNT(*) as c FROM master_kelas').get() as { c: number }).c;
  if (kelasCount === 0) {
    const insertKelas = db.prepare(
      'INSERT INTO master_kelas (nama_kelas, tingkat, wali_kelas, ruang, kapasitas) VALUES (?, ?, ?, ?, 32)'
    );
    const tx = db.transaction(() => {
      for (const k of DEFAULT_KELAS) {
        insertKelas.run(k, k.charAt(0), '', 'Ruang 1');
      }
    });
    tx();
  }
}

seedInitialDefaults();

// High-speed in-memory caches for concurrent student access
let cachedSettings: SchoolSettings | null = null;
let cachedClasses: string[] | null = null;
const cachedStudentQuestions = new Map<string, StudentQuestion[]>();
const cachedFullQuestions = new Map<string, Question[]>();
const cachedPublicExams = new Map<string, PublicExamItem[]>();

export function invalidateSettingsCache(): void {
  cachedSettings = null;
}

export function invalidateExamCache(): void {
  cachedPublicExams.clear();
}

export function invalidateQuestionCache(): void {
  cachedStudentQuestions.clear();
  cachedFullQuestions.clear();
}

export function invalidateClassCache(): void {
  cachedClasses = null;
}

function nowFormatted(): string {
  return new Intl.DateTimeFormat('id-ID', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace(/\./g, ':');
}

export function ekstraksiJenjangKelas(kelasStr: string): string {
  const s = String(kelasStr || '').trim().toUpperCase();
  const match = s.match(/[789]/);
  if (match) return match[0];
  if (/\bIX\b/.test(s)) return '9';
  if (/\bVIII\b/.test(s)) return '8';
  if (/\bVII\b/.test(s)) return '7';
  return '';
}

// Admin credentials & persistent signing secret helpers
export function getOrCreateDbSessionSecret(generator: () => string): string {
  const existing = db.prepare("SELECT value FROM settings WHERE key = '__auth_secret'").get() as
    | { value: string }
    | undefined;
  if (existing?.value) return existing.value;
  const created = generator();
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('__auth_secret', ?)").run(created);
  const stored = db.prepare("SELECT value FROM settings WHERE key = '__auth_secret'").get() as
    | { value: string }
    | undefined;
  return stored?.value || created;
}

export function getAdminCredential(): { username: string; passwordHash: string } | null {
  const row = db.prepare('SELECT username, password_hash FROM admin_credentials WHERE id = 1').get() as
    | { username: string; password_hash: string }
    | undefined;
  return row ? { username: row.username, passwordHash: row.password_hash } : null;
}

export function saveAdminCredential(username: string, passwordHash: string): void {
  db.prepare(
    'INSERT OR REPLACE INTO admin_credentials (id, username, password_hash, created_at) VALUES (1, ?, ?, ?)'
  ).run(username, passwordHash, new Date().toISOString());
}

// Settings
export function getSettings(): SchoolSettings {
  if (cachedSettings) return cachedSettings;
  const rows = db.prepare("SELECT key, value FROM settings WHERE key NOT LIKE '__%'").all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  cachedSettings = {
    ...DEFAULT_SETTINGS,
    ...map,
    kopSuratMode: map.kopSuratMode === 'gambar' ? 'gambar' : 'teks',
    tampilkanSkorSiswa: map.tampilkanSkorSiswa === 'TIDAK' ? 'TIDAK' : 'YA',
    maxPelanggaran: Number(map.maxPelanggaran) || DEFAULT_SETTINGS.maxPelanggaran,
  };
  return cachedSettings;
}

export function saveSettings(partial: Partial<SchoolSettings>): SchoolSettings {
  const current = getSettings();
  const merged: SchoolSettings = {
    ...current,
    ...partial,
    kopSuratMode: partial.kopSuratMode === 'gambar' ? 'gambar' : partial.kopSuratMode === 'teks' ? 'teks' : current.kopSuratMode,
    tampilkanSkorSiswa: partial.tampilkanSkorSiswa === 'TIDAK' ? 'TIDAK' : partial.tampilkanSkorSiswa === 'YA' ? 'YA' : current.tampilkanSkorSiswa,
    maxPelanggaran: Math.max(1, Math.min(10, Number(partial.maxPelanggaran ?? current.maxPelanggaran) || 3)),
  };
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(merged)) {
      upsert.run(k, String(v ?? ''));
    }
  });
  tx();
  invalidateSettingsCache();
  return merged;
}

// Public classes list (cached)
export function getPublicClasses(): string[] {
  if (cachedClasses) return cachedClasses;
  const rows = db.prepare('SELECT nama_kelas FROM master_kelas ORDER BY tingkat ASC, nama_kelas ASC').all() as Array<{
    nama_kelas: string;
  }>;
  cachedClasses = rows.length ? rows.map((r) => r.nama_kelas) : [...DEFAULT_KELAS];
  return cachedClasses;
}

// Exams
export function getAllExams(): ExamSchedule[] {
  const rows = db.prepare('SELECT * FROM exams ORDER BY id DESC').all() as Array<{
    id: number;
    nama: string;
    mapel: string;
    kelas: string;
    durasi: number;
    token: string;
    status: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    nama: r.nama,
    mapel: r.mapel,
    kelas: r.kelas,
    durasi: r.durasi,
    token: r.token,
    status: r.status === 'AKTIF' ? 'AKTIF' : 'NONAKTIF',
    createdAt: r.created_at,
  }));
}

export function getActiveExamsForClass(kelas: string): PublicExamItem[] {
  const cleanKelas = String(kelas || '').trim().toUpperCase();
  if (!cleanKelas) return [];
  if (cachedPublicExams.has(cleanKelas)) {
    return cachedPublicExams.get(cleanKelas)!;
  }
  const rows = db
    .prepare(
      "SELECT id, nama, mapel, kelas, durasi FROM exams WHERE UPPER(status) = 'AKTIF' AND UPPER(kelas) = ? ORDER BY id DESC"
    )
    .all(cleanKelas) as PublicExamItem[];
  cachedPublicExams.set(cleanKelas, rows);
  return rows;
}

export function getExamById(id: number): ExamSchedule | null {
  const r = db.prepare('SELECT * FROM exams WHERE id = ?').get(id) as
    | {
        id: number;
        nama: string;
        mapel: string;
        kelas: string;
        durasi: number;
        token: string;
        status: string;
        created_at: string;
      }
    | undefined;
  if (!r) return null;
  return {
    id: r.id,
    nama: r.nama,
    mapel: r.mapel,
    kelas: r.kelas,
    durasi: r.durasi,
    token: r.token,
    status: r.status === 'AKTIF' ? 'AKTIF' : 'NONAKTIF',
    createdAt: r.created_at,
  };
}

export function createExam(data: {
  nama: string;
  mapel: string;
  kelas: string;
  durasi: number;
  token: string;
}): ExamSchedule {
  const now = nowFormatted();
  const info = db
    .prepare('INSERT INTO exams (nama, mapel, kelas, durasi, token, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      data.nama.trim(),
      data.mapel.trim(),
      data.kelas.trim().toUpperCase(),
      Math.max(1, Number(data.durasi) || 90),
      data.token.trim().toUpperCase(),
      'AKTIF',
      now
    );
  invalidateExamCache();
  return getExamById(Number(info.lastInsertRowid))!;
}

export function updateExam(
  id: number,
  data: {
    nama: string;
    mapel: string;
    kelas: string;
    durasi: number;
    token: string;
  }
): ExamSchedule | null {
  const existing = getExamById(id);
  if (!existing) return null;
  db.prepare('UPDATE exams SET nama = ?, mapel = ?, kelas = ?, durasi = ?, token = ? WHERE id = ?').run(
    data.nama.trim(),
    data.mapel.trim(),
    data.kelas.trim().toUpperCase(),
    Math.max(1, Number(data.durasi) || 90),
    data.token.trim().toUpperCase(),
    id
  );
  invalidateExamCache();
  return getExamById(id);
}

export function toggleExamStatus(id: number): ExamSchedule | null {
  const existing = getExamById(id);
  if (!existing) return null;
  const nextStatus = existing.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
  db.prepare('UPDATE exams SET status = ? WHERE id = ?').run(nextStatus, id);
  invalidateExamCache();
  return getExamById(id);
}

export function deleteExam(id: number): boolean {
  const res = db.prepare('DELETE FROM exams WHERE id = ?').run(id);
  invalidateExamCache();
  return res.changes > 0;
}

// Questions
function mapQuestionRow(r: {
  id: number;
  kelas: string;
  mapel: string;
  tipe: string;
  pertanyaan: string;
  opsi_a: string;
  opsi_b: string;
  opsi_c: string;
  opsi_d: string;
  kunci: string;
  bobot: number;
  created_at: string;
}): Question {
  return {
    id: r.id,
    kelas: r.kelas,
    mapel: r.mapel,
    tipe: (r.tipe as QuestionType) || 'PG',
    pertanyaan: r.pertanyaan,
    opsiA: r.opsi_a,
    opsiB: r.opsi_b,
    opsiC: r.opsi_c,
    opsiD: r.opsi_d,
    kunci: r.kunci,
    bobot: Number(r.bobot) || 1,
    createdAt: r.created_at,
  };
}

export function getAllQuestions(): Question[] {
  const rows = db.prepare('SELECT * FROM questions ORDER BY id DESC').all() as Array<
    Parameters<typeof mapQuestionRow>[0]
  >;
  return rows.map(mapQuestionRow);
}

export function getQuestionsWithKeysForExam(mapel: string, kelasSiswa: string): Question[] {
  const jenjang = ekstraksiJenjangKelas(kelasSiswa);
  const cacheKey = `${mapel.trim().toLowerCase()}::${jenjang}`;
  if (cachedFullQuestions.has(cacheKey)) {
    return cachedFullQuestions.get(cacheKey)!;
  }
  const rows = db
    .prepare('SELECT * FROM questions WHERE LOWER(TRIM(mapel)) = LOWER(TRIM(?)) ORDER BY id ASC')
    .all(mapel) as Array<Parameters<typeof mapQuestionRow>[0]>;
  const filtered = rows
    .map(mapQuestionRow)
    .filter((q) => {
      const qk = String(q.kelas || 'SEMUA').trim().toUpperCase();
      return !jenjang || qk === 'SEMUA' || qk === '' || qk === jenjang;
    });
  cachedFullQuestions.set(cacheKey, filtered);
  return filtered;
}

export function getStudentQuestionsForExam(mapel: string, kelasSiswa: string): StudentQuestion[] {
  const jenjang = ekstraksiJenjangKelas(kelasSiswa);
  const cacheKey = `${mapel.trim().toLowerCase()}::${jenjang}`;
  if (cachedStudentQuestions.has(cacheKey)) {
    return cachedStudentQuestions.get(cacheKey)!;
  }
  const full = getQuestionsWithKeysForExam(mapel, kelasSiswa);
  const safe = full.map(({ kunci: _omit, ...rest }) => rest);
  cachedStudentQuestions.set(cacheKey, safe);
  return safe;
}

export function saveQuestion(input: {
  id?: number;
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
}): Question {
  const cleanBobot = Math.max(1, Number(input.bobot) || 1);
  if (input.id) {
    db.prepare(
      `UPDATE questions SET kelas = ?, mapel = ?, tipe = ?, pertanyaan = ?, opsi_a = ?, opsi_b = ?, opsi_c = ?, opsi_d = ?, kunci = ?, bobot = ? WHERE id = ?`
    ).run(
      input.kelas.trim(),
      input.mapel.trim(),
      input.tipe,
      input.pertanyaan,
      input.opsiA || '',
      input.opsiB || '',
      input.opsiC || '',
      input.opsiD || '',
      input.kunci || '',
      cleanBobot,
      input.id
    );
    invalidateQuestionCache();
    const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(input.id) as Parameters<typeof mapQuestionRow>[0];
    return mapQuestionRow(row);
  }
  const now = nowFormatted();
  const info = db
    .prepare(
      `INSERT INTO questions (kelas, mapel, tipe, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci, bobot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.kelas.trim(),
      input.mapel.trim(),
      input.tipe,
      input.pertanyaan,
      input.opsiA || '',
      input.opsiB || '',
      input.opsiC || '',
      input.opsiD || '',
      input.kunci || '',
      cleanBobot,
      now
    );
  invalidateQuestionCache();
  const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(info.lastInsertRowid)) as Parameters<
    typeof mapQuestionRow
  >[0];
  return mapQuestionRow(row);
}

export function saveQuestionsBatch(
  list: Array<{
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
  }>
): number {
  const now = nowFormatted();
  const stmt = db.prepare(
    `INSERT INTO questions (kelas, mapel, tipe, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci, bobot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const q of list) {
      stmt.run(
        String(q.kelas || '7').trim(),
        String(q.mapel || '').trim(),
        q.tipe || 'PG',
        q.pertanyaan || '',
        q.opsiA || '',
        q.opsiB || '',
        q.opsiC || '',
        q.opsiD || '',
        q.kunci || '',
        Math.max(1, Number(q.bobot) || 1),
        now
      );
    }
  });
  tx();
  invalidateQuestionCache();
  return list.length;
}

export function deleteQuestion(id: number): boolean {
  const res = db.prepare('DELETE FROM questions WHERE id = ?').run(id);
  invalidateQuestionCache();
  return res.changes > 0;
}

// Results & Duplicate check
export function hasStudentFinishedExam(nama: string, kelas: string, mapel: string): boolean {
  const row = db
    .prepare(
      'SELECT id FROM results WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND LOWER(TRIM(kelas)) = LOWER(TRIM(?)) AND LOWER(TRIM(mapel)) = LOWER(TRIM(?)) LIMIT 1'
    )
    .get(nama, kelas, mapel);
  return Boolean(row);
}

export function getAllResults(): ExamResult[] {
  const rows = db.prepare('SELECT * FROM results ORDER BY id DESC').all() as Array<{
    id: number;
    timestamp: string;
    nama: string;
    kelas: string;
    mapel: string;
    nilai: number;
    jumlah_benar: number;
    total_soal: number;
    pelanggaran: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    timestamp: r.timestamp,
    nama: r.nama,
    kelas: r.kelas,
    mapel: r.mapel,
    nilai: Number(r.nilai),
    jumlahBenar: Number(r.jumlah_benar),
    totalSoal: Number(r.total_soal),
    pelanggaran: Number(r.pelanggaran),
  }));
}

export function saveExamResult(payload: {
  nama: string;
  kelas: string;
  mapel: string;
  nilai: number;
  jumlahBenar: number;
  totalSoal: number;
  pelanggaran: number;
}): ExamResult {
  const ts = nowFormatted();
  const info = db
    .prepare(
      'INSERT INTO results (timestamp, nama, kelas, mapel, nilai, jumlah_benar, total_soal, pelanggaran) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      ts,
      payload.nama.trim(),
      payload.kelas.trim(),
      payload.mapel.trim(),
      payload.nilai,
      payload.jumlahBenar,
      payload.totalSoal,
      payload.pelanggaran
    );
  return {
    id: Number(info.lastInsertRowid),
    timestamp: ts,
    ...payload,
  };
}

export function updateExamResult(
  id: number,
  payload: {
    nama: string;
    kelas: string;
    mapel: string;
    nilai: number;
    jumlahBenar: number;
    totalSoal: number;
    pelanggaran: number;
  }
): ExamResult | null {
  const existing = db.prepare('SELECT id, timestamp FROM results WHERE id = ?').get(id) as
    | { id: number; timestamp: string }
    | undefined;
  if (!existing) return null;
  db.prepare(
    'UPDATE results SET nama = ?, kelas = ?, mapel = ?, nilai = ?, jumlah_benar = ?, total_soal = ?, pelanggaran = ? WHERE id = ?'
  ).run(
    payload.nama.trim(),
    payload.kelas.trim().toUpperCase(),
    payload.mapel.trim(),
    Number(payload.nilai) || 0,
    Number(payload.jumlahBenar) || 0,
    Math.max(0, Number(payload.totalSoal) || 0),
    Math.max(0, Number(payload.pelanggaran) || 0),
    id
  );
  return {
    id,
    timestamp: existing.timestamp,
    nama: payload.nama.trim(),
    kelas: payload.kelas.trim().toUpperCase(),
    mapel: payload.mapel.trim(),
    nilai: Number(payload.nilai) || 0,
    jumlahBenar: Number(payload.jumlahBenar) || 0,
    totalSoal: Math.max(0, Number(payload.totalSoal) || 0),
    pelanggaran: Math.max(0, Number(payload.pelanggaran) || 0),
  };
}

export function deleteResult(id: number): boolean {
  return db.prepare('DELETE FROM results WHERE id = ?').run(id).changes > 0;
}

// Server-side authoritative grading
export function scoreQuestionServer(
  soal: Question,
  answer: unknown
): { rasio: number; skor: number } {
  const bobot = Number(soal.bobot) || 1;
  const kunci = String(soal.kunci || '').trim();
  const t = String(soal.tipe || 'PG').trim().toLowerCase();

  if (t.includes('komplek')) {
    const sk = new Set(
      kunci
        .toUpperCase()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const ss = new Set(
      Array.isArray(answer) ? answer.map((s) => String(s).trim().toUpperCase()).filter(Boolean) : []
    );
    if (!ss.size || !sk.size) return { rasio: 0, skor: 0 };
    let b = 0;
    let s = 0;
    ss.forEach((p) => {
      if (sk.has(p)) b++;
      else s++;
    });
    const r = b === 0 ? 0 : Math.min(1, Math.max(0, (b - 0.5 * s) / sk.size));
    return { rasio: r, skor: r * bobot };
  }

  if (t === 'bs' || t.includes('benar')) {
    const rows = [soal.opsiA, soal.opsiB, soal.opsiC, soal.opsiD]
      .map((v) => {
        const p = String(v || '').split('|');
        return [p[0] || '', (p[1] || 'B').trim().toUpperCase()];
      })
      .filter((r) => r[0].trim() !== '');
    if (!rows.length) return { rasio: 0, skor: 0 };
    let b = 0;
    if (typeof answer === 'object' && answer !== null) {
      const obj = answer as Record<string, unknown>;
      rows.forEach((r, i) => {
        if (String(obj[`row_${i}`] || '').trim().toUpperCase() === r[1]) b++;
      });
    }
    const ras = b / rows.length;
    return { rasio: ras, skor: ras * bobot };
  }

  if (t.includes('uraian') || t === 'essay') {
    const norm = (s: unknown) =>
      String(s || '')
        .replace(/<[^>]*>/g, ' ')
        .toLowerCase()
        .replace(/[^a-z0-9.\-\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const jn = norm(answer);
    if (!jn || !kunci) return { rasio: 0, skor: 0 };
    let best = 0;
    kunci
      .split(/[;|]/)
      .map(norm)
      .filter(Boolean)
      .forEach((kn) => {
        if (jn === kn) {
          best = 1;
        } else {
          const tks = kn.split(' ').filter(Boolean);
          const tss = jn.split(' ').filter(Boolean);
          let hit = 0;
          tks.forEach((tk) => {
            if (tss.includes(tk)) hit++;
          });
          const r = tks.length ? hit / tks.length : 0;
          if (r > best) best = r >= 0.9 ? 1 : r < 0.2 ? 0 : r;
        }
      });
    return { rasio: best, skor: best * bobot };
  }

  const isCorrect =
    String(answer || '').trim().toUpperCase() === kunci.toUpperCase() && kunci !== '';
  return isCorrect ? { rasio: 1, skor: bobot } : { rasio: 0, skor: 0 };
}

// Monitoring Sessions
function mapMonitoringRow(r: {
  id: number;
  session_id: string;
  nama: string;
  kelas: string;
  mapel: string;
  status: string;
  terjawab: number;
  total_soal: number;
  pelanggaran: number;
  command: string;
  login_time: string;
  last_active_ms: number;
  last_active_text: string;
  keterangan: string;
}): MonitoringSession {
  return {
    id: r.id,
    sessionId: r.session_id,
    nama: r.nama,
    kelas: r.kelas,
    mapel: r.mapel,
    status: r.status as MonitoringSession['status'],
    terjawab: Number(r.terjawab) || 0,
    totalSoal: Number(r.total_soal) || 0,
    pelanggaran: Number(r.pelanggaran) || 0,
    command: (r.command || '') as MonitoringSession['command'],
    loginTime: r.login_time,
    lastActive: r.last_active_text,
    idleSeconds: Math.max(0, Math.floor((Date.now() - Number(r.last_active_ms || Date.now())) / 1000)),
    keterangan: r.keterangan || '',
  };
}

export function getAllMonitoring(): MonitoringSession[] {
  const rows = db.prepare('SELECT * FROM monitoring ORDER BY id DESC').all() as Array<
    Parameters<typeof mapMonitoringRow>[0]
  >;
  return rows.map(mapMonitoringRow);
}

export function upsertMonitoringSession(input: {
  sessionId: string;
  nama: string;
  kelas: string;
  mapel: string;
  status?: MonitoringSession['status'];
  terjawab?: number;
  totalSoal?: number;
  pelanggaran?: number;
  keterangan?: string;
}): MonitoringSession {
  const nowMs = Date.now();
  const nowStr = nowFormatted();
  const existing = db
    .prepare('SELECT * FROM monitoring WHERE session_id = ?')
    .get(input.sessionId) as Parameters<typeof mapMonitoringRow>[0] | undefined;

  if (existing) {
    const nextStatus = existing.status === 'SELESAI' || existing.status === 'DIRESET' || existing.status === 'DIHENTIKAN'
      ? existing.status
      : input.status || existing.status;
    db.prepare(
      `UPDATE monitoring SET terjawab = ?, total_soal = ?, pelanggaran = ?, status = ?, last_active_ms = ?, last_active_text = ?, keterangan = COALESCE(NULLIF(?, ''), keterangan) WHERE session_id = ?`
    ).run(
      input.terjawab ?? existing.terjawab,
      input.totalSoal ?? existing.total_soal,
      input.pelanggaran ?? existing.pelanggaran,
      nextStatus,
      nowMs,
      nowStr,
      input.keterangan ?? '',
      input.sessionId
    );
  } else {
    db.prepare(
      `INSERT INTO monitoring (session_id, nama, kelas, mapel, status, terjawab, total_soal, pelanggaran, command, login_time, last_active_ms, last_active_text, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`
    ).run(
      input.sessionId,
      input.nama,
      input.kelas,
      input.mapel,
      input.status || 'SEDANG UJIAN',
      input.terjawab ?? 0,
      input.totalSoal ?? 0,
      input.pelanggaran ?? 0,
      nowStr,
      nowMs,
      nowStr,
      input.keterangan || ''
    );
  }
  const row = db.prepare('SELECT * FROM monitoring WHERE session_id = ?').get(input.sessionId) as Parameters<
    typeof mapMonitoringRow
  >[0];
  return mapMonitoringRow(row);
}

export function markMonitoringFinished(sessionId: string, terjawab: number, totalSoal: number, pelanggaran: number): void {
  const nowMs = Date.now();
  const nowStr = nowFormatted();
  db.prepare(
    `UPDATE monitoring SET status = 'SELESAI', terjawab = ?, total_soal = ?, pelanggaran = ?, command = '', last_active_ms = ?, last_active_text = ? WHERE session_id = ?`
  ).run(terjawab, totalSoal, pelanggaran, nowMs, nowStr, sessionId);
}

export function executeMonitoringAction(
  id: number,
  aksi: 'RESET' | 'SELESAIKAN' | 'HAPUS' | 'BERSIHKAN_SELESAI'
): { targetSessionId?: string; command?: 'RESET' | 'SELESAI_PAKSA' } {
  if (aksi === 'BERSIHKAN_SELESAI') {
    db.prepare("DELETE FROM monitoring WHERE status IN ('SELESAI', 'DIRESET', 'DIHENTIKAN')").run();
    return {};
  }
  const row = db.prepare('SELECT * FROM monitoring WHERE id = ?').get(id) as
    | Parameters<typeof mapMonitoringRow>[0]
    | undefined;
  if (!row) return {};
  if (aksi === 'HAPUS') {
    db.prepare('DELETE FROM monitoring WHERE id = ?').run(id);
    return {};
  }
  if (aksi === 'RESET') {
    db.prepare("UPDATE monitoring SET status = 'DIRESET', command = 'RESET', keterangan = 'Sesi direset admin' WHERE id = ?").run(id);
    return { targetSessionId: row.session_id, command: 'RESET' };
  }
  if (aksi === 'SELESAIKAN') {
    db.prepare(
      "UPDATE monitoring SET status = 'DIHENTIKAN', command = 'SELESAI_PAKSA', keterangan = 'Dihentikan paksa admin' WHERE id = ?"
    ).run(id);
    return { targetSessionId: row.session_id, command: 'SELESAI_PAKSA' };
  }
  return {};
}

// Master Mapel
export function getAllMasterMapel(): MasterMapel[] {
  const rows = db.prepare('SELECT * FROM master_mapel ORDER BY id ASC').all() as Array<{
    id: number;
    kode: string;
    nama_mapel: string;
    kelompok: string;
    kkm: number;
    guru_pengampu: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    kode: r.kode,
    namaMapel: r.nama_mapel,
    kelompok: r.kelompok,
    kkm: r.kkm,
    guruPengampu: r.guru_pengampu,
  }));
}

export function saveMasterMapel(data: Omit<MasterMapel, 'id'> & { id?: number }): MasterMapel {
  if (data.id) {
    db.prepare(
      'UPDATE master_mapel SET kode = ?, nama_mapel = ?, kelompok = ?, kkm = ?, guru_pengampu = ? WHERE id = ?'
    ).run(data.kode, data.namaMapel.trim(), data.kelompok, Number(data.kkm) || 75, data.guruPengampu || '', data.id);
    return { ...data, id: data.id };
  }
  const info = db
    .prepare('INSERT INTO master_mapel (kode, nama_mapel, kelompok, kkm, guru_pengampu) VALUES (?, ?, ?, ?, ?)')
    .run(data.kode, data.namaMapel.trim(), data.kelompok, Number(data.kkm) || 75, data.guruPengampu || '');
  return { ...data, id: Number(info.lastInsertRowid) };
}

export function deleteMasterMapel(id: number): boolean {
  return db.prepare('DELETE FROM master_mapel WHERE id = ?').run(id).changes > 0;
}

// Master Guru
export function getAllMasterGuru(): MasterGuru[] {
  const rows = db.prepare('SELECT * FROM master_guru ORDER BY nama ASC').all() as Array<{
    id: number;
    nip: string;
    nama: string;
    jabatan: string;
    mapel: string;
    no_hp: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    nip: r.nip,
    nama: r.nama,
    jabatan: r.jabatan,
    mapel: r.mapel,
    noHp: r.no_hp,
  }));
}

export function saveMasterGuru(data: Omit<MasterGuru, 'id'> & { id?: number }): MasterGuru {
  if (data.id) {
    db.prepare('UPDATE master_guru SET nip = ?, nama = ?, jabatan = ?, mapel = ?, no_hp = ? WHERE id = ?').run(
      data.nip || '-',
      data.nama.trim(),
      data.jabatan || 'Guru Mapel',
      data.mapel || '',
      data.noHp || '',
      data.id
    );
    return { ...data, id: data.id };
  }
  const info = db
    .prepare('INSERT INTO master_guru (nip, nama, jabatan, mapel, no_hp) VALUES (?, ?, ?, ?, ?)')
    .run(data.nip || '-', data.nama.trim(), data.jabatan || 'Guru Mapel', data.mapel || '', data.noHp || '');
  return { ...data, id: Number(info.lastInsertRowid) };
}

export function deleteMasterGuru(id: number): boolean {
  return db.prepare('DELETE FROM master_guru WHERE id = ?').run(id).changes > 0;
}

// Master Siswa
export function getAllMasterSiswa(): MasterSiswa[] {
  const rows = db.prepare('SELECT * FROM master_siswa ORDER BY kelas ASC, nama ASC').all() as Array<{
    id: number;
    nis: string;
    no_peserta: string;
    nama: string;
    jk: string;
    kelas: string;
    ruang: string;
    sesi: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    nis: r.nis,
    noPeserta: r.no_peserta,
    nama: r.nama,
    jk: r.jk === 'P' ? 'P' : 'L',
    kelas: r.kelas,
    ruang: r.ruang,
    sesi: r.sesi,
  }));
}

export function saveMasterSiswa(data: Omit<MasterSiswa, 'id'> & { id?: number }): MasterSiswa {
  const jk = data.jk === 'P' ? 'P' : 'L';
  if (data.id) {
    db.prepare(
      'UPDATE master_siswa SET nis = ?, no_peserta = ?, nama = ?, jk = ?, kelas = ?, ruang = ?, sesi = ? WHERE id = ?'
    ).run(
      data.nis || '',
      data.noPeserta || '',
      data.nama.trim(),
      jk,
      data.kelas.trim().toUpperCase(),
      data.ruang || 'Ruang 1',
      data.sesi || 'Sesi 1',
      data.id
    );
    return { ...data, jk, id: data.id };
  }
  const info = db
    .prepare(
      'INSERT INTO master_siswa (nis, no_peserta, nama, jk, kelas, ruang, sesi) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      data.nis || '',
      data.noPeserta || '',
      data.nama.trim(),
      jk,
      data.kelas.trim().toUpperCase(),
      data.ruang || 'Ruang 1',
      data.sesi || 'Sesi 1'
    );
  return { ...data, jk, id: Number(info.lastInsertRowid) };
}

export function saveMasterSiswaBatch(list: Array<Omit<MasterSiswa, 'id'>>): number {
  const stmt = db.prepare(
    'INSERT INTO master_siswa (nis, no_peserta, nama, jk, kelas, ruang, sesi) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const tx = db.transaction(() => {
    for (const s of list) {
      stmt.run(
        s.nis || '',
        s.noPeserta || '',
        s.nama.trim(),
        s.jk === 'P' ? 'P' : 'L',
        s.kelas.trim().toUpperCase(),
        s.ruang || 'Ruang 1',
        s.sesi || 'Sesi 1'
      );
    }
  });
  tx();
  return list.length;
}

export function deleteMasterSiswa(id: number): boolean {
  return db.prepare('DELETE FROM master_siswa WHERE id = ?').run(id).changes > 0;
}

// Master Kelas
export function getAllMasterKelas(): MasterKelas[] {
  const rows = db.prepare('SELECT * FROM master_kelas ORDER BY tingkat ASC, nama_kelas ASC').all() as Array<{
    id: number;
    nama_kelas: string;
    tingkat: string;
    wali_kelas: string;
    ruang: string;
    kapasitas: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    namaKelas: r.nama_kelas,
    tingkat: r.tingkat,
    waliKelas: r.wali_kelas,
    ruang: r.ruang,
    kapasitas: Number(r.kapasitas) || 32,
  }));
}

export function saveMasterKelas(data: Omit<MasterKelas, 'id'> & { id?: number }): MasterKelas {
  if (data.id) {
    db.prepare(
      'UPDATE master_kelas SET nama_kelas = ?, tingkat = ?, wali_kelas = ?, ruang = ?, kapasitas = ? WHERE id = ?'
    ).run(
      data.namaKelas.trim().toUpperCase(),
      data.tingkat,
      data.waliKelas || '',
      data.ruang || 'Ruang 1',
      Math.max(1, Number(data.kapasitas) || 32),
      data.id
    );
    invalidateClassCache();
    return { ...data, id: data.id };
  }
  const info = db
    .prepare(
      'INSERT INTO master_kelas (nama_kelas, tingkat, wali_kelas, ruang, kapasitas) VALUES (?, ?, ?, ?, ?)'
    )
    .run(
      data.namaKelas.trim().toUpperCase(),
      data.tingkat,
      data.waliKelas || '',
      data.ruang || 'Ruang 1',
      Math.max(1, Number(data.kapasitas) || 32)
    );
  invalidateClassCache();
  return { ...data, id: Number(info.lastInsertRowid) };
}

export function deleteMasterKelas(id: number): boolean {
  const res = db.prepare('DELETE FROM master_kelas WHERE id = ?').run(id);
  invalidateClassCache();
  return res.changes > 0;
}

// Dashboard aggregation
export function getDashboardSummary(): DashboardSummary {
  const examStats = db
    .prepare(
      "SELECT COUNT(*) as total, SUM(CASE WHEN status = 'AKTIF' THEN 1 ELSE 0 END) as aktif FROM exams"
    )
    .get() as { total: number; aktif: number | null };

  const qStats = db
    .prepare(
      'SELECT COUNT(*) as total, COUNT(DISTINCT mapel) as mapels, COUNT(DISTINCT kelas) as kelas FROM questions'
    )
    .get() as { total: number; mapels: number; kelas: number };

  const rStats = db
    .prepare(
      'SELECT COUNT(*) as total, AVG(nilai) as avg_nilai, COUNT(DISTINCT nama) as peserta FROM results'
    )
    .get() as { total: number; avg_nilai: number | null; peserta: number };

  const cutoffMs = Date.now() - 180 * 1000;
  const monOnline = db
    .prepare("SELECT COUNT(*) as online FROM monitoring WHERE status = 'SEDANG UJIAN' AND last_active_ms >= ?")
    .get(cutoffMs) as { online: number };

  const totalUjian = Number(examStats.total) || 0;
  const ujianAktif = Number(examStats.aktif) || 0;
  return {
    totalUjian,
    ujianAktif,
    ujianNonaktif: Math.max(0, totalUjian - ujianAktif),
    totalSoal: Number(qStats.total) || 0,
    totalMapelSoal: Number(qStats.mapels) || 0,
    totalKelasSoal: Number(qStats.kelas) || 0,
    totalNilai: Number(rStats.total) || 0,
    rataRataNilai: Number((rStats.avg_nilai || 0).toFixed(2)),
    totalPesertaUnik: Number(rStats.peserta) || 0,
    siswaOnline: Number(monOnline.online) || 0,
  };
}
