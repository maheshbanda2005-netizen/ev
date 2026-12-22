import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[UI ErrorBoundary]', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-bg px-4 py-12">
        <div className="card w-full max-w-lg p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertTriangle size={24} />
          </div>
          <h1 className="text-xl font-extrabold text-brand-deep">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-brand-muted">
            The screen hit an unexpected error. Your data is safe — try reloading or returning to the home page.
          </p>
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 font-mono text-xs text-red-800">
            {this.state.error.message || 'Unexpected rendering error'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn btn-primary btn-sm"
            >
              <RotateCcw size={14} /> Reload page
            </button>
            <a
              href="/"
              onClick={() => this.setState({ error: null })}
              className="btn btn-outline btn-sm no-underline"
            >
              <Home size={14} /> Back to home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
