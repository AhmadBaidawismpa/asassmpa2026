import { useCallback, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, HelpCircle, Info, X } from 'lucide-react';
import { AdminPortal } from './components/AdminPortal.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

function detectInitialRoute(): 'student' | 'admin' {
  const params = new URLSearchParams(window.location.search);
  if (params.get('page') === 'admin' || window.location.pathname.startsWith('/admin')) {
    return 'admin';
  }
  return 'student';
}

export default function App() {
  const [route, setRoute] = useState<'student' | 'admin'>(detectInitialRoute);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    danger: boolean;
  } | null>(null);

  const confirmResolverRef = useRef<((value: boolean) => void) | null>(null);
  const toastIdRef = useRef(1);

  const notify = useCallback((message: string, type: ToastType = 'info') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const confirmAction = useCallback((message: string, danger = false) => {
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState({ message, danger });
    });
  }, []);

  const resolveConfirm = (answer: boolean) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolver) resolver(answer);
  };

  const navigateTo = (target: 'student' | 'admin') => {
    setRoute(target);
    const nextUrl = target === 'admin' ? '/admin' : '/';
    window.history.pushState({}, '', nextUrl);
  };

  return (
    <>
      {route === 'admin' ? (
        <AdminPortal
          onBackToStudent={() => navigateTo('student')}
          notify={notify}
          confirmAction={confirmAction}
        />
      ) : (
        <StudentPortal onOpenAdmin={() => navigateTo('admin')} notify={notify} />
      )}

      {/* Global Toasts */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-4 right-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => {
          const Icon =
            t.type === 'success'
              ? CheckCircle2
              : t.type === 'error'
              ? AlertCircle
              : Info;
          const borderColor =
            t.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : t.type === 'error'
              ? 'border-red-300 bg-red-50 text-red-950'
              : t.type === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-sky-300 bg-sky-50 text-sky-950';
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg ${borderColor}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Global Confirm Modal */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => resolveConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <HelpCircle className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Konfirmasi Tindakan</h3>
            </div>
            <p className="mb-5 text-xs leading-relaxed text-slate-600">{confirmState.message}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white ${
                  confirmState.danger
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                Ya, Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
