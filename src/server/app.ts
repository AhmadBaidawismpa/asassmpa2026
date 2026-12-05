import 'dotenv/config';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  claimFirstRunAdmin,
  getAuthConfigurationState,
  requireAdmin,
  signAdminToken,
  verifyAdminCredentials,
  verifyAdminToken,
} from './auth.ts';
import {
  createExam,
  deleteExam,
  deleteMasterGuru,
  deleteMasterKelas,
  deleteMasterMapel,
  deleteMasterSiswa,
  deleteQuestion,
  deleteResult,
  executeMonitoringAction,
  getActiveExamsForClass,
  getAllExams,
  getAllMasterGuru,
  getAllMasterKelas,
  getAllMasterMapel,
  getAllMasterSiswa,
  getAllMonitoring,
  getAllQuestions,
  getAllResults,
  getDashboardSummary,
  getExamById,
  getPublicClasses,
  getQuestionsWithKeysForExam,
  getSettings,
  getStudentQuestionsForExam,
  hasStudentFinishedExam,
  markMonitoringFinished,
  saveExamResult,
  saveMasterGuru,
  saveMasterKelas,
  saveMasterMapel,
  saveMasterSiswa,
  saveMasterSiswaBatch,
  saveQuestion,
  saveQuestionsBatch,
  saveSettings,
  scoreQuestionServer,
  toggleExamStatus,
  updateExam,
  updateExamResult,
  upsertMonitoringSession,
} from './db.ts';
import { parseDocumentExact } from './documentParser.ts';
import { generateQuestionsManual } from './gemini.ts';
import type { QuestionType } from '../types.ts';

export interface ApiAppHooks {
  onMonitoringBroadcast?: () => void;
  onStudentCommand?: (sessionId: string, command: 'RESET' | 'SELESAI_PAKSA') => void;
}

export function createApiApp(hooks: ApiAppHooks = {}) {
  const app = express();
  const broadcastMonitoring = () => hooks.onMonitoringBroadcast?.();
  const notifyStudentCommand = (sessionId: string, command: 'RESET' | 'SELESAI_PAKSA') =>
    hooks.onStudentCommand?.(sessionId, command);

  app.set('trust proxy', true);
  app.use(compression());

  // Guard against platforms like Vercel @vercel/node that may pre-populate req.body on JSON requests
  const jsonParser = express.json({ limit: '25mb' });
  app.use((req, res, next) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('multipart/form-data')) {
      next();
      return;
    }
    if (
      req.readable === false ||
      (req.body !== undefined && typeof req.body === 'object' && !Buffer.isBuffer(req.body))
    ) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
  });

  // ==========================================================
  // PUBLIC STUDENT API (NO ANSWER KEYS EXPOSED)
  // ==========================================================

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/public/bootstrap', (_req, res) => {
    const settings = getSettings();
    const classes = getPublicClasses();
    res.json({
      settings: {
        logoUrl: settings.logoUrl,
        namaSekolah: settings.namaSekolah,
        subJudulSekolah: settings.subJudulSekolah,
        namaUjianAktif: settings.namaUjianAktif,
        tahunAjaran: settings.tahunAjaran,
        footerText: settings.footerText,
        tampilkanSkorSiswa: settings.tampilkanSkorSiswa,
        maxPelanggaran: settings.maxPelanggaran,
      },
      classes,
    });
  });

  app.get('/api/public/exams', (req, res) => {
    const kelas = String(req.query.kelas || '').trim();
    if (!kelas) {
      res.json({ exams: [] });
      return;
    }
    res.json({ exams: getActiveExamsForClass(kelas) });
  });

  app.post('/api/public/exams/start', (req, res) => {
    const body = (req.body || {}) as {
      nama?: string;
      kelas?: string;
      examId?: number;
      token?: string;
    };
    const nama = String(body.nama || '').trim();
    const kelas = String(body.kelas || '').trim().toUpperCase();
    const examId = Number(body.examId);
    const token = String(body.token || '').trim().toUpperCase();

    if (!nama || !kelas || !examId || !token) {
      res.status(400).json({ error: 'Lengkapi nama, kelas, mata pelajaran, dan token ujian.' });
      return;
    }

    const exam = getExamById(examId);
    if (!exam || exam.status !== 'AKTIF' || exam.kelas.toUpperCase() !== kelas) {
      res.status(404).json({ error: 'Jadwal ujian tidak ditemukan atau belum diaktifkan untuk kelas ini.' });
      return;
    }

    if (token !== exam.token.trim().toUpperCase()) {
      res.status(403).json({ error: 'Token ujian salah! Periksa kembali token dari pengawas.' });
      return;
    }

    if (hasStudentFinishedExam(nama, kelas, exam.mapel)) {
      res.status(409).json({ error: 'Anda sudah selesai mengikuti ujian ini.' });
      return;
    }

    const questions = getStudentQuestionsForExam(exam.mapel, kelas);
    if (!questions.length) {
      res.status(404).json({ error: `Soal untuk mapel ${exam.mapel} kelas ${kelas} belum tersedia.` });
      return;
    }

    const shuffled = [...questions];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const sessionId = `SES-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    upsertMonitoringSession({
      sessionId,
      nama,
      kelas,
      mapel: exam.mapel,
      status: 'SEDANG UJIAN',
      terjawab: 0,
      totalSoal: shuffled.length,
      pelanggaran: 0,
    });
    broadcastMonitoring();

    res.json({
      sessionId,
      exam: {
        id: exam.id,
        nama: exam.nama,
        mapel: exam.mapel,
        kelas: exam.kelas,
        durasi: exam.durasi,
      },
      questions: shuffled,
    });
  });

  // HTTP heartbeat fallback when WebSockets are unavailable (e.g. serverless deployments)
  app.post('/api/public/exams/heartbeat', (req, res) => {
    const body = (req.body || {}) as {
      sessionId?: string;
      nama?: string;
      kelas?: string;
      mapel?: string;
      terjawab?: number;
      totalSoal?: number;
      pelanggaran?: number;
    };
    const sessionId = String(body.sessionId || '').trim();
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID wajib diisi.' });
      return;
    }
    const session = upsertMonitoringSession({
      sessionId,
      nama: String(body.nama || ''),
      kelas: String(body.kelas || ''),
      mapel: String(body.mapel || ''),
      terjawab: Number(body.terjawab) || 0,
      totalSoal: Number(body.totalSoal) || 0,
      pelanggaran: Number(body.pelanggaran) || 0,
    });
    broadcastMonitoring();
    res.json({ ok: true, command: session.command || '' });
  });

  app.post('/api/public/exams/submit', (req, res) => {
    const body = (req.body || {}) as {
      sessionId?: string;
      nama?: string;
      kelas?: string;
      mapel?: string;
      answers?: Record<string, unknown>;
      pelanggaran?: number;
    };
    const sessionId = String(body.sessionId || '');
    const nama = String(body.nama || '').trim();
    const kelas = String(body.kelas || '').trim().toUpperCase();
    const mapel = String(body.mapel || '').trim();
    const answers = (body.answers && typeof body.answers === 'object' ? body.answers : {}) as Record<string, unknown>;
    const pelanggaran = Math.max(0, Number(body.pelanggaran) || 0);

    if (!nama || !kelas || !mapel) {
      res.status(400).json({ error: 'Data peserta tidak lengkap.' });
      return;
    }

    const fullQuestions = getQuestionsWithKeysForExam(mapel, kelas);
    let totalBobot = 0;
    let perolehanBobot = 0;
    let totalRasio = 0;
    let terjawab = 0;

    for (const q of fullQuestions) {
      const bobot = Number(q.bobot) || 1;
      totalBobot += bobot;
      const ans = answers[String(q.id)];
      const hasAns = Array.isArray(ans)
        ? ans.length > 0
        : typeof ans === 'object' && ans !== null
        ? Object.values(ans).some((v) => String(v || '').trim() !== '')
        : String(ans || '').trim() !== '';
      if (hasAns) terjawab++;

      const scored = scoreQuestionServer(q, ans);
      perolehanBobot += scored.skor;
      totalRasio += scored.rasio;
    }

    const totalSoal = fullQuestions.length;
    const jumlahBenar = Number(totalRasio.toFixed(2));
    const nilai = totalBobot > 0 ? Math.round((perolehanBobot / totalBobot) * 100) : 0;

    if (!hasStudentFinishedExam(nama, kelas, mapel)) {
      saveExamResult({
        nama,
        kelas,
        mapel,
        nilai,
        jumlahBenar,
        totalSoal,
        pelanggaran,
      });
    }

    if (sessionId) {
      markMonitoringFinished(sessionId, terjawab, totalSoal, pelanggaran);
      broadcastMonitoring();
    }

    const settings = getSettings();
    res.json({
      ok: true,
      nilai,
      jumlahBenar,
      totalSoal,
      tampilkanSkorSiswa: settings.tampilkanSkorSiswa,
    });
  });

  // ==========================================================
  // ADMIN AUTH ROUTES
  // ==========================================================

  app.get('/api/admin/auth-status', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = verifyAdminToken(token);
    const state = getAuthConfigurationState();
    const settings = getSettings();
    res.json({
      configured: state.configured,
      defaultUsername: state.defaultUsername,
      authenticated: Boolean(verified),
      username: verified?.username || null,
      logoUrl: settings.logoUrl,
      namaSekolah: settings.namaSekolah,
      subJudulSekolah: settings.subJudulSekolah,
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const { username, password } = (req.body || {}) as { username?: string; password?: string };
    const result = claimFirstRunAdmin(String(username || 'OPSSMPA'), String(password || ''));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const cleanUser = String(username || 'OPSSMPA').trim();
    const token = signAdminToken(cleanUser);
    res.json({ ok: true, token, username: cleanUser });
  });

  app.post('/api/admin/login', (req, res) => {
    const { username, password } = (req.body || {}) as { username?: string; password?: string };
    const state = getAuthConfigurationState();
    if (!state.configured) {
      res.status(409).json({ error: 'Silakan buat akun admin pertama kali terlebih dahulu.' });
      return;
    }
    if (!verifyAdminCredentials(String(username || ''), String(password || ''))) {
      res.status(401).json({ error: 'Username atau password salah!' });
      return;
    }
    const cleanUser = String(username || '').trim();
    const token = signAdminToken(cleanUser);
    res.json({ ok: true, token, username: cleanUser });
  });

  // ==========================================================
  // PROTECTED ADMIN API ROUTES
  // ==========================================================

  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    res.json({
      summary: getDashboardSummary(),
      settings: getSettings(),
    });
  });

  app.get('/api/admin/exams', requireAdmin, (_req, res) => {
    res.json({ exams: getAllExams() });
  });

  app.post('/api/admin/exams', requireAdmin, (req, res) => {
    const body = (req.body || {}) as {
      nama?: string;
      mapel?: string;
      kelas?: string;
      durasi?: number;
      token?: string;
    };
    if (!body.nama || !body.mapel || !body.kelas || !body.token) {
      res.status(400).json({ error: 'Semua kolom ujian wajib diisi.' });
      return;
    }
    const exam = createExam({
      nama: String(body.nama),
      mapel: String(body.mapel),
      kelas: String(body.kelas),
      durasi: Number(body.durasi) || 90,
      token: String(body.token),
    });
    res.json({ exam });
  });

  app.put('/api/admin/exams/:id', requireAdmin, (req, res) => {
    const body = (req.body || {}) as {
      nama?: string;
      mapel?: string;
      kelas?: string;
      durasi?: number;
      token?: string;
    };
    if (!body.nama || !body.mapel || !body.kelas || !body.token) {
      res.status(400).json({ error: 'Semua kolom ujian wajib diisi.' });
      return;
    }
    const exam = updateExam(Number(req.params.id), {
      nama: String(body.nama),
      mapel: String(body.mapel),
      kelas: String(body.kelas),
      durasi: Number(body.durasi) || 90,
      token: String(body.token),
    });
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    res.json({ exam });
  });

  app.post('/api/admin/exams/:id/toggle', requireAdmin, (req, res) => {
    const exam = toggleExamStatus(Number(req.params.id));
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    res.json({ exam });
  });

  app.delete('/api/admin/exams/:id', requireAdmin, (req, res) => {
    deleteExam(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/admin/monitoring', requireAdmin, (_req, res) => {
    res.json({ sessions: getAllMonitoring() });
  });

  app.post('/api/admin/monitoring/action', requireAdmin, (req, res) => {
    const { id, aksi } = (req.body || {}) as {
      id?: number;
      aksi?: 'RESET' | 'SELESAIKAN' | 'HAPUS' | 'BERSIHKAN_SELESAI';
    };
    if (!aksi) {
      res.status(400).json({ error: 'Aksi tidak valid.' });
      return;
    }
    const outcome = executeMonitoringAction(Number(id) || 0, aksi);
    if (outcome.targetSessionId && outcome.command) {
      notifyStudentCommand(outcome.targetSessionId, outcome.command);
    }
    broadcastMonitoring();
    res.json({ ok: true, sessions: getAllMonitoring() });
  });

  app.get('/api/admin/questions', requireAdmin, (_req, res) => {
    res.json({ questions: getAllQuestions() });
  });

  app.post('/api/admin/questions', requireAdmin, (req, res) => {
    const b = (req.body || {}) as {
      id?: number;
      kelas?: string;
      mapel?: string;
      tipe?: QuestionType;
      pertanyaan?: string;
      opsiA?: string;
      opsiB?: string;
      opsiC?: string;
      opsiD?: string;
      kunci?: string;
      bobot?: number;
    };
    if (!b.kelas || !b.mapel || !b.pertanyaan) {
      res.status(400).json({ error: 'Kelas, mata pelajaran, dan pertanyaan wajib diisi.' });
      return;
    }
    const question = saveQuestion({
      id: b.id ? Number(b.id) : undefined,
      kelas: String(b.kelas),
      mapel: String(b.mapel),
      tipe: (b.tipe || 'PG') as QuestionType,
      pertanyaan: String(b.pertanyaan),
      opsiA: String(b.opsiA || ''),
      opsiB: String(b.opsiB || ''),
      opsiC: String(b.opsiC || ''),
      opsiD: String(b.opsiD || ''),
      kunci: String(b.kunci || ''),
      bobot: Number(b.bobot) || 1,
    });
    res.json({ question });
  });

  app.post('/api/admin/questions/batch', requireAdmin, (req, res) => {
    const { soal } = (req.body || {}) as {
      soal?: Array<{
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
      }>;
    };
    if (!Array.isArray(soal) || soal.length === 0) {
      res.status(400).json({ error: 'Daftar soal kosong.' });
      return;
    }
    const saved = saveQuestionsBatch(soal);
    res.json({ saved });
  });

  app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
    deleteQuestion(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/admin/results', requireAdmin, (_req, res) => {
    res.json({ results: getAllResults() });
  });

  app.put('/api/admin/results/:id', requireAdmin, (req, res) => {
    const b = (req.body || {}) as {
      nama?: string;
      kelas?: string;
      mapel?: string;
      nilai?: number;
      jumlahBenar?: number;
      totalSoal?: number;
      pelanggaran?: number;
    };
    if (!b.nama || !b.kelas || !b.mapel) {
      res.status(400).json({ error: 'Nama, kelas, dan mata pelajaran wajib diisi.' });
      return;
    }
    const updated = updateExamResult(Number(req.params.id), {
      nama: String(b.nama),
      kelas: String(b.kelas),
      mapel: String(b.mapel),
      nilai: Number(b.nilai) || 0,
      jumlahBenar: Number(b.jumlahBenar) || 0,
      totalSoal: Number(b.totalSoal) || 0,
      pelanggaran: Number(b.pelanggaran) || 0,
    });
    if (!updated) {
      res.status(404).json({ error: 'Data nilai tidak ditemukan.' });
      return;
    }
    res.json({ result: updated });
  });

  app.delete('/api/admin/results/:id', requireAdmin, (req, res) => {
    deleteResult(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/admin/master', requireAdmin, (_req, res) => {
    res.json({
      mapel: getAllMasterMapel(),
      guru: getAllMasterGuru(),
      siswa: getAllMasterSiswa(),
      kelas: getAllMasterKelas(),
    });
  });

  app.post('/api/admin/master/mapel', requireAdmin, (req, res) => {
    const b = (req.body || {}) as {
      id?: number;
      kode?: string;
      namaMapel?: string;
      kelompok?: string;
      kkm?: number;
      guruPengampu?: string;
    };
    if (!b.namaMapel) {
      res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
      return;
    }
    res.json({
      item: saveMasterMapel({
        id: b.id ? Number(b.id) : undefined,
        kode: String(b.kode || ''),
        namaMapel: String(b.namaMapel),
        kelompok: String(b.kelompok || 'Umum'),
        kkm: Number(b.kkm) || 75,
        guruPengampu: String(b.guruPengampu || ''),
      }),
    });
  });

  app.delete('/api/admin/master/mapel/:id', requireAdmin, (req, res) => {
    deleteMasterMapel(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/master/guru', requireAdmin, (req, res) => {
    const b = (req.body || {}) as {
      id?: number;
      nip?: string;
      nama?: string;
      jabatan?: string;
      mapel?: string;
      noHp?: string;
    };
    if (!b.nama) {
      res.status(400).json({ error: 'Nama guru wajib diisi.' });
      return;
    }
    res.json({
      item: saveMasterGuru({
        id: b.id ? Number(b.id) : undefined,
        nip: String(b.nip || '-'),
        nama: String(b.nama),
        jabatan: String(b.jabatan || 'Guru Mapel'),
        mapel: String(b.mapel || ''),
        noHp: String(b.noHp || ''),
      }),
    });
  });

  app.delete('/api/admin/master/guru/:id', requireAdmin, (req, res) => {
    deleteMasterGuru(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/master/siswa', requireAdmin, (req, res) => {
    const b = (req.body || {}) as {
      id?: number;
      nis?: string;
      noPeserta?: string;
      nama?: string;
      jk?: 'L' | 'P';
      kelas?: string;
      ruang?: string;
      sesi?: string;
    };
    if (!b.nama || !b.kelas) {
      res.status(400).json({ error: 'Nama siswa dan kelas wajib diisi.' });
      return;
    }
    res.json({
      item: saveMasterSiswa({
        id: b.id ? Number(b.id) : undefined,
        nis: String(b.nis || ''),
        noPeserta: String(b.noPeserta || ''),
        nama: String(b.nama),
        jk: b.jk === 'P' ? 'P' : 'L',
        kelas: String(b.kelas),
        ruang: String(b.ruang || 'Ruang 1'),
        sesi: String(b.sesi || 'Sesi 1'),
      }),
    });
  });

  app.post('/api/admin/master/siswa/batch', requireAdmin, (req, res) => {
    const { list } = (req.body || {}) as {
      list?: Array<{
        nis: string;
        noPeserta: string;
        nama: string;
        jk: 'L' | 'P';
        kelas: string;
        ruang: string;
        sesi: string;
      }>;
    };
    if (!Array.isArray(list) || !list.length) {
      res.status(400).json({ error: 'Daftar siswa kosong.' });
      return;
    }
    const saved = saveMasterSiswaBatch(list);
    res.json({ saved });
  });

  app.delete('/api/admin/master/siswa/:id', requireAdmin, (req, res) => {
    deleteMasterSiswa(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/master/kelas', requireAdmin, (req, res) => {
    const b = (req.body || {}) as {
      id?: number;
      namaKelas?: string;
      tingkat?: string;
      waliKelas?: string;
      ruang?: string;
      kapasitas?: number;
    };
    if (!b.namaKelas) {
      res.status(400).json({ error: 'Nama kelas wajib diisi.' });
      return;
    }
    res.json({
      item: saveMasterKelas({
        id: b.id ? Number(b.id) : undefined,
        namaKelas: String(b.namaKelas),
        tingkat: String(b.tingkat || b.namaKelas.charAt(0) || '7'),
        waliKelas: String(b.waliKelas || ''),
        ruang: String(b.ruang || 'Ruang 1'),
        kapasitas: Number(b.kapasitas) || 32,
      }),
    });
  });

  app.delete('/api/admin/master/kelas/:id', requireAdmin, (req, res) => {
    deleteMasterKelas(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/admin/settings', requireAdmin, (_req, res) => {
    res.json({ settings: getSettings() });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const saved = saveSettings(req.body || {});
    res.json({ settings: saved });
  });

  app.post('/api/admin/documents/parse', requireAdmin, upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Silakan unggah file dokumen terlebih dahulu.' });
        return;
      }
      const b = (req.body || {}) as {
        kelas?: string;
        mapel?: string;
        tipe?: QuestionType;
      };
      const parsed = await parseDocumentExact({
        filename: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
        defaultKelas: String(b.kelas || '7'),
        defaultMapel: String(b.mapel || ''),
        defaultTipe: (b.tipe || 'PG') as QuestionType,
      });
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membaca dokumen.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/admin/ai/generate', requireAdmin, async (req, res) => {
    try {
      const b = (req.body || {}) as {
        kelas?: string;
        mapel?: string;
        topik?: string;
        jumlah?: number;
        tipe?: string;
        kesulitan?: string;
        instruksi?: string;
      };
      if (!b.kelas || !b.mapel || !b.topik) {
        res.status(400).json({ error: 'Kelas, mata pelajaran, dan topik wajib diisi.' });
        return;
      }
      const soal = await generateQuestionsManual({
        kelas: String(b.kelas),
        mapel: String(b.mapel),
        topik: String(b.topik),
        jumlah: Number(b.jumlah) || 10,
        tipe: String(b.tipe || 'PG'),
        kesulitan: String(b.kesulitan || 'Campuran'),
        instruksi: String(b.instruksi || ''),
      });
      res.json({ soal });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membuat soal dengan Gemini.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/admin/ai/generate-document', requireAdmin, upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      const b = (req.body || {}) as {
        kelas?: string;
        mapel?: string;
        tipe?: QuestionType;
      };
      if (!file) {
        res.status(400).json({ error: 'Silakan unggah dokumen terlebih dahulu.' });
        return;
      }
      const parsed = await parseDocumentExact({
        filename: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
        defaultKelas: String(b.kelas || '7'),
        defaultMapel: String(b.mapel || ''),
        defaultTipe: (b.tipe || 'PG') as QuestionType,
      });
      res.json({ ...parsed, soal: parsed.questions });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membaca dokumen.';
      res.status(500).json({ error: message });
    }
  });

  // Always return JSON for API routes instead of HTML error pages
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  return app;
}
