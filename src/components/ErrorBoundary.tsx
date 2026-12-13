import { Component, ReactNode } from 'react';
import { clearUserStorageData } from '../utils/storage';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level error boundary with a safe recovery action for corrupted local data.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || '發生未預期的介面錯誤',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application error caught by ErrorBoundary:', error);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = (): void => {
    clearUserStorageData();
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center bg-slate-50 p-6 text-center text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="w-full rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <h1 className="text-base font-bold text-rose-600 dark:text-rose-400">
            頁面暫時無法顯示
          </h1>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            程式執行時發生異常，您可先重新整理頁面；若問題持續，可能是本機快取的活動資料格式異常所致。
          </p>
          {this.state.errorMessage && (
            <p className="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {this.state.errorMessage}
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              重新整理頁面
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50"
            >
              清除異常暫存資料並重載
            </button>
          </div>
        </div>
      </div>
    );
  }
}
