import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORAGE_PREFIX } from '@/lib/persistence/repository';
import { downloadText } from '@/lib/utils/download';

interface State {
  error: Error | null;
}

/**
 * Last line of defence: if rendering ever fails, show a recovery screen that
 * lets the user save their data instead of a blank page.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  private downloadBackup = () => {
    const data: Record<string, unknown> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(STORAGE_PREFIX)) continue;
        const raw = localStorage.getItem(key);
        try {
          data[key] = raw ? JSON.parse(raw) : raw;
        } catch {
          data[key] = raw;
        }
      }
    } catch {
      // storage unavailable
    }
    downloadText('gridfinity-organizer-recovery.json', JSON.stringify(data, null, 2));
  };

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center bg-bg p-6">
        <div className="max-w-md rounded-[10px] border border-line bg-surface p-6 shadow-md">
          <h1 className="text-[16px] font-semibold text-fg">Something went wrong</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-fg-2">
            The app hit an unexpected error. Your layouts are still stored in this browser. Reload
            to continue, or download a backup of your data first.
          </p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-[6px] bg-surface-2 p-2 text-[11px] text-fg-3">
            {this.state.error.message}
          </pre>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-8 rounded-[5px] bg-accent px-3 text-[13px] font-medium text-on-accent"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={this.downloadBackup}
              className="h-8 rounded-[5px] border border-line-strong px-3 text-[13px] font-medium text-fg"
            >
              Download data backup
            </button>
          </div>
        </div>
      </div>
    );
  }
}
