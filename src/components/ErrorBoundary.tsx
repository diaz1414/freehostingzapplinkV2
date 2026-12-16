import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

/** Top-level error boundary so a render error never leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, message: error instanceof Error ? error.message : 'Unknown render error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-obsidian px-4 text-center text-ink">
        <p className="ceremonial text-danger">RENDER ERROR</p>
        <h1 className="display-title text-2xl">Terjadi kesalahan tampilan.</h1>
        <p className="max-w-md text-sm text-ink-muted">
          Something broke while rendering. Reload the page to restore the app.
        </p>
        <pre className="max-w-full overflow-x-auto border border-border-hairline bg-surface p-3 text-left text-[11px] text-ink-dim">
          {this.state.message}
        </pre>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Muat Ulang / Reload
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
