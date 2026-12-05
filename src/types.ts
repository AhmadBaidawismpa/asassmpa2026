export type QuestionType = 'PG' | 'PG_Komplek' | 'BS' | 'Uraian Singkat';

export interface SchoolSettings {
  logoUrl: string;
  kopSuratMode: 'teks' | 'gambar';
  kopSuratUrl: string;
  namaYayasan: string;
  namaSekolah: string;
  subJudulSekolah: string;
  alamatSekolah: string;
  kontakSekolah: string;
  npsn: string;
  akreditasi: string;
  kotaSurat: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  proktor: string;
  nipProktor: string;
  namaUjianAktif: string;
  tahunAjaran: string;
  teksMarquee: string;
  footerText: string;
  tampilkanSkorSiswa: 'YA' | 'TIDAK';
  maxPelanggaran: number;
}

export interface ExamSchedule {
  id: number;
  nama: string;
  mapel: string;
  kelas: string;
  durasi: number;
  token: string;
  status: 'AKTIF' | 'NONAKTIF';
  createdAt: string;
}

export interface PublicExamItem {
  id: number;
  nama: string;
  mapel: string;
  kelas: string;
  durasi: number;
}

export interface Question {
  id: number;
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
  createdAt?: string;
}

export type StudentQuestion = Omit<Question, 'kunci'>;

export interface MonitoringSession {
  id: number;
  sessionId: string;
  nama: string;
  kelas: string;
  mapel: string;
  status: 'SEDANG UJIAN' | 'SELESAI' | 'DIRESET' | 'DIHENTIKAN';
  terjawab: number;
  totalSoal: number;
  pelanggaran: number;
  command: '' | 'RESET' | 'SELESAI_PAKSA';
  loginTime: string;
  lastActive: string;
  idleSeconds: number;
  keterangan: string;
}

export interface ExamResult {
  id: number;
  timestamp: string;
  nama: string;
  kelas: string;
  mapel: string;
  nilai: number;
  jumlahBenar: number;
  totalSoal: number;
  pelanggaran: number;
}

export interface MasterMapel {
  id: number;
  kode: string;
  namaMapel: string;
  kelompok: string;
  kkm: number;
  guruPengampu: string;
}

export interface MasterGuru {
  id: number;
  nip: string;
  nama: string;
  jabatan: string;
  mapel: string;
  noHp: string;
}

export interface MasterSiswa {
  id: number;
  nis: string;
  noPeserta: string;
  nama: string;
  jk: 'L' | 'P';
  kelas: string;
  ruang: string;
  sesi: string;
}

export interface MasterKelas {
  id: number;
  namaKelas: string;
  tingkat: string;
  waliKelas: string;
  ruang: string;
  kapasitas: number;
}

export interface DashboardSummary {
  totalUjian: number;
  ujianAktif: number;
  ujianNonaktif: number;
  totalSoal: number;
  totalMapelSoal: number;
  totalKelasSoal: number;
  totalNilai: number;
  rataRataNilai: number;
  totalPesertaUnik: number;
  siswaOnline: number;
}
