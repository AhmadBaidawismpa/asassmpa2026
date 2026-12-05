import { Component, type ErrorInfo, type ReactNode, useCallback, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, HelpCircle, Info, X } from 'lucide-react';
import { AdminPortal } from './components/AdminPortal.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Terjadi kesalahan pada aplikasi.' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled cleanly by fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-base font-bold text-slate-900">Gagal Memuat Halaman</h1>
            <p className="mt-2 text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function detectInitialRoute(): 'student' | 'admin' {
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname;
  const hash = window.location.hash;
  if (
    params.get('page') === 'admin' ||
    path === '/admin' ||
    path.startsWith('/admin/') ||
    hash.includes('admin')
  ) {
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
    const currentPath = window.location.pathname;
    const isRootHosting = currentPath === '/' || currentPath === '/admin' || currentPath === '/admin/';
    if (isRootHosting) {
      const nextUrl = target === 'admin' ? '/admin' : '/';
      window.history.pushState({}, '', nextUrl);
    } else {
      const url = new URL(window.location.href);
      if (target === 'admin') url.searchParams.set('page', 'admin');
      else url.searchParams.delete('page');
      window.history.pushState({}, '', `${url.pathname}${url.search}`);
    }
  };

  return (
    <AppErrorBoundary>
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
    </AppErrorBoundary>
  );
}
