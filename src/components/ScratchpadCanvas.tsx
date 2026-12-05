import { useEffect, useRef, useState } from 'react';
import { Eraser, Grid, MousePointer, Pen, RotateCcw, Trash2 } from 'lucide-react';

interface ScratchpadCanvasProps {
  visible: boolean;
  questionIndex: number;
}

const PEN_COLORS = [
  { label: 'Hitam', hex: '#1e293b' },
  { label: 'Biru', hex: '#0284c7' },
  { label: 'Merah', hex: '#dc2626' },
];

export function ScratchpadCanvas({ visible, questionIndex }: ScratchpadCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const memoryRef = useRef<Record<number, { current?: string; stack: string[] }>>({});
  const isDrawingRef = useRef(false);

  const [mode, setMode] = useState<'pen' | 'pointer' | 'eraser'>('pen');
  const [color, setColor] = useState('#1e293b');
  const [showGrid, setShowGrid] = useState(false);

  const saveCurrent = (idx: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (!memoryRef.current[idx]) memoryRef.current[idx] = { stack: [] };
    memoryRef.current[idx].current = cv.toDataURL();
  };

  const loadForQuestion = (idx: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const saved = memoryRef.current[idx]?.current;
    if (saved) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, window.innerWidth, window.innerHeight);
      img.src = saved;
    }
  };

  const pushUndo = (idx: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (!memoryRef.current[idx]) memoryRef.current[idx] = { stack: [] };
    const stack = memoryRef.current[idx].stack;
    if (stack.length >= 15) stack.shift();
    stack.push(cv.toDataURL());
  };

  useEffect(() => {
    const resize = () => {
      const cv = canvasRef.current;
      if (!cv) return;
      const snapshot = cv.toDataURL();
      const dpr = window.devicePixelRatio || 1;
      cv.width = window.innerWidth * dpr;
      cv.height = window.innerHeight * dpr;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, window.innerWidth, window.innerHeight);
      img.src = snapshot;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    if (visible) {
      loadForQuestion(questionIndex);
    }
  }, [questionIndex, visible]);

  if (!visible) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'pointer') return;
    const cv = canvasRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    pushUndo(questionIndex);
    isDrawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || mode === 'pointer') return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = color;
    ctx.lineWidth = mode === 'eraser' ? 22 : 2.5;
    ctx.lineTo(e.clientX, e.clientY);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    saveCurrent(questionIndex);
  };

  const handleUndo = () => {
    const entry = memoryRef.current[questionIndex];
    if (!entry?.stack.length) return;
    entry.current = entry.stack.pop();
    loadForQuestion(questionIndex);
  };

  const handleClear = () => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    pushUndo(questionIndex);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    saveCurrent(questionIndex);
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`fixed inset-0 z-40 h-screen w-screen touch-none ${
          mode === 'pointer' ? 'pointer-events-none' : 'cursor-crosshair'
        }`}
        style={
          showGrid
            ? {
                backgroundImage:
                  'linear-gradient(to right, rgba(5,150,105,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(5,150,105,0.09) 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }
            : undefined
        }
      />

      <div
        role="toolbar"
        aria-label="Alat Papan Oretan"
        className="fixed top-16 right-4 z-50 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur"
      >
        <button
          type="button"
          onClick={() => setMode('pen')}
          title="Mode Tulis"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            mode === 'pen' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Pen className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setMode('pointer')}
          title="Pilih Jawaban (Tembus Klik)"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            mode === 'pointer' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <MousePointer className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        {PEN_COLORS.map((c) => (
          <button
            key={c.hex}
            type="button"
            title={c.label}
            onClick={() => {
              setColor(c.hex);
              setMode('pen');
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              color === c.hex && mode === 'pen' ? 'border-emerald-500 bg-emerald-50' : 'border-transparent hover:bg-slate-100'
            }`}
          >
            <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ backgroundColor: c.hex }} />
          </button>
        ))}

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <button
          type="button"
          onClick={() => setMode(mode === 'eraser' ? 'pen' : 'eraser')}
          title="Penghapus"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            mode === 'eraser' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Eraser className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleUndo}
          title="Undo"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowGrid((prev) => !prev)}
          title="Grid Kotak"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            showGrid ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Grid className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleClear}
          title="Bersihkan Oretan"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </>
  );
}
