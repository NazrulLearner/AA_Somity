// src/components/ErrorBoundary.tsx
// Render crash / lazy-chunk load failure হলে blank page-এর বদলে
// Bangla fallback card দেখায়। Error-এর stack/message user-কে দেখানো হয় না —
// শুধু console-এ log হয়।
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** এই মান বদলালে (যেমন route বদলালে) error state নিজে থেকেই clear হয়। */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Render error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-gray-100 bg-white p-6 text-center shadow">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50">
            <TriangleAlert className="h-6 w-6 text-amber-600" />
          </div>
          <p className="text-gray-700">
            কিছু একটা সমস্যা হয়েছে — এই পেজটি দেখানো যাচ্ছে না।
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleRetry}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              আবার চেষ্টা করুন
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              পেজ রিলোড করুন
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
