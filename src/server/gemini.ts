import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import mammoth from 'mammoth';
import type { QuestionType } from '../types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface GeneratedQuestionDraft {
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

const QUESTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    soal: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          tipe: {
            type: Type.STRING,
            description: "Harus salah satu dari: 'PG', 'PG_Komplek', 'BS', 'Uraian Singkat'.",
          },
          pertanyaan: {
            type: Type.STRING,
            description: 'Teks soal jelas. Gunakan $...$ untuk rumus matematika LaTeX jika diperlukan.',
          },
          opsiA: {
            type: Type.STRING,
            description: 'Pilihan A (untuk PG/PG_Komplek), atau format "Pernyataan 1|B" / "Pernyataan 1|S" untuk BS, kosong untuk Uraian Singkat.',
          },
          opsiB: {
            type: Type.STRING,
            description: 'Pilihan B (untuk PG/PG_Komplek), atau format "Pernyataan 2|B" / "Pernyataan 2|S" untuk BS.',
          },
          opsiC: {
            type: Type.STRING,
            description: 'Pilihan C (untuk PG/PG_Komplek), atau format "Pernyataan 3|B" / "Pernyataan 3|S" untuk BS.',
          },
          opsiD: {
            type: Type.STRING,
            description: 'Pilihan D (untuk PG/PG_Komplek), atau format "Pernyataan 4|B" / "Pernyataan 4|S" untuk BS.',
          },
          kunci: {
            type: Type.STRING,
            description: 'PG: "A"/"B"/"C"/"D". PG_Komplek: "A,C". BS: "BS_TABLE". Uraian Singkat: jawaban singkat yang tepat.',
          },
          bobot: {
            type: Type.NUMBER,
            description: 'Bobot skor integer positif (misalnya 1 atau 2).',
          },
        },
        required: ['tipe', 'pertanyaan', 'opsiA', 'opsiB', 'opsiC', 'opsiD', 'kunci', 'bobot'],
      },
    },
  },
  required: ['soal'],
};

function normalizeQuestionType(raw: string, fallback: string): QuestionType {
  const s = String(raw || fallback || 'PG').trim().toLowerCase();
  if (s.includes('komplek')) return 'PG_Komplek';
  if (s === 'bs' || s.includes('benar')) return 'BS';
  if (s.includes('uraian') || s.includes('essay')) return 'Uraian Singkat';
  return 'PG';
}

function buildSystemInstruction(params: {
  kelas: string;
  mapel: string;
  jumlah: number;
  tipe: string;
  kesulitan: string;
  instruksi?: string;
}): string {
  return [
    'Anda adalah pembuat soal asesmen profesional untuk SMP (Kurikulum Merdeka Indonesia).',
    `Buat tepat ${params.jumlah} soal berkualitas tinggi untuk Kelas ${params.kelas}, Mata Pelajaran ${params.mapel}.`,
    `Jenis soal yang diminta: ${params.tipe}. Tingkat kesulitan: ${params.kesulitan}.`,
    'Aturan format ketat:',
    '1. Untuk tipe "PG": isi opsiA..opsiD tanpa awalan huruf "A.", kunci hanya satu huruf kapital ("A", "B", "C", atau "D").',
    '2. Untuk tipe "PG_Komplek": isi opsiA..opsiD tanpa awalan huruf, kunci berisi lebih dari satu huruf dipisah koma, misal "A,C".',
    '3. Untuk tipe "BS": isi opsiA..opsiD dengan format "Teks pernyataan|B" atau "Teks pernyataan|S", dan set kunci = "BS_TABLE".',
    '4. Untuk tipe "Uraian Singkat": kosongkan opsiA..opsiD, isi kunci dengan jawaban singkat padat (jika ada variasi jawaban pisahkan dengan ";").',
    '5. Jika ada rumus matematika/IPA, gunakan format LaTeX $...$ atau $$...$$.',
    params.instruksi ? `Instruksi tambahan dari guru: ${params.instruksi}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function parseGeneratedOutput(
  text: string | undefined,
  kelas: string,
  mapel: string,
  requestedTipe: string
): GeneratedQuestionDraft[] {
  const cleaned = (text || '{}').trim();
  const parsed = JSON.parse(cleaned) as { soal?: Array<Record<string, unknown>> };
  const items = Array.isArray(parsed.soal) ? parsed.soal : [];
  return items.map((q) => ({
    kelas: String(kelas),
    mapel,
    tipe: normalizeQuestionType(String(q.tipe || ''), requestedTipe),
    pertanyaan: String(q.pertanyaan || ''),
    opsiA: String(q.opsiA || ''),
    opsiB: String(q.opsiB || ''),
    opsiC: String(q.opsiC || ''),
    opsiD: String(q.opsiD || ''),
    kunci: String(q.kunci || '').trim(),
    bobot: Math.max(1, Number(q.bobot) || 1),
  }));
}

export async function generateQuestionsManual(params: {
  kelas: string;
  mapel: string;
  topik: string;
  jumlah: number;
  tipe: string;
  kesulitan: string;
  instruksi?: string;
}): Promise<GeneratedQuestionDraft[]> {
  const ai = getGeminiClient();
  const jumlah = Math.max(1, Math.min(50, Number(params.jumlah) || 10));
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Topik / Materi Utama: ${params.topik}\nBuatlah ${jumlah} soal asesmen lengkap beserta kunci jawaban sesuai aturan.`,
    config: {
      systemInstruction: buildSystemInstruction({ ...params, jumlah }),
      responseMimeType: 'application/json',
      responseSchema: QUESTION_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });
  return parseGeneratedOutput(response.text, params.kelas, params.mapel, params.tipe);
}

export async function generateQuestionsFromDocument(params: {
  kelas: string;
  mapel: string;
  jumlah: number;
  tipe: string;
  kesulitan: string;
  instruksi?: string;
  filename: string;
  mimeType: string;
  fileBuffer: Buffer;
}): Promise<GeneratedQuestionDraft[]> {
  const ai = getGeminiClient();
  const jumlah = Math.max(1, Math.min(50, Number(params.jumlah) || 10));
  const ext = params.filename.split('.').pop()?.toLowerCase() || '';

  const systemInstruction = buildSystemInstruction({ ...params, jumlah });

  if (ext === 'pdf' || params.mimeType === 'application/pdf') {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: params.fileBuffer.toString('base64'),
            },
          },
          {
            text: `Berdasarkan materi pada dokumen "${params.filename}" di atas, buatlah ${jumlah} soal asesmen lengkap beserta kunci jawabannya.`,
          },
        ],
      },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: QUESTION_RESPONSE_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    return parseGeneratedOutput(response.text, params.kelas, params.mapel, params.tipe);
  }

  let extractedText = '';
  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer: params.fileBuffer });
    extractedText = result.value || '';
  } else {
    extractedText = params.fileBuffer.toString('utf8');
    if (ext === 'html' || ext === 'htm') {
      extractedText = extractedText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    }
  }

  const trimmedText = extractedText.trim().slice(0, 60000);
  if (!trimmedText) {
    throw new Error('Isi teks dokumen kosong atau tidak dapat dibaca.');
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Dokumen sumber (${params.filename}):\n\n${trimmedText}\n\nBerdasarkan dokumen di atas, buatlah ${jumlah} soal asesmen lengkap beserta kunci jawabannya.`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: QUESTION_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return parseGeneratedOutput(response.text, params.kelas, params.mapel, params.tipe);
}
