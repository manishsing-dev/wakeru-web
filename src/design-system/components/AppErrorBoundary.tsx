'use client';

import React, { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react';

const ErrorPanel = lazy(() => import('./AppErrorPanel'));

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class AppErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('AppErrorBoundary caught error:', error, info.componentStack);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <Suspense fallback={<div role="alert" className="p-6"><p>Something went wrong.</p><button type="button" onClick={this.handleRetry}>Try again</button></div>}>
          <ErrorPanel message={this.state.error?.message || 'An unexpected display error occurred. Please retry.'} onRetry={this.handleRetry} />
        </Suspense>
      );
    }

    return this.props.children;
  }
}

export default AppErrorBoundary;
