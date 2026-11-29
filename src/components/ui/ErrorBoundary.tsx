import React from 'react';
import { clearAllLocalWorkspaceData } from '../../storage/workspaceStorage';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    // Log minimal error name without leaking local user state
    console.error('SmogSync UI boundary caught error:', error.name);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleResetAndReload = (): void => {
    clearAllLocalWorkspaceData();
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="min-h-screen bg-[#F6F8F7] text-[#172B28] flex items-center justify-center p-6"
      >
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8">
          <p className="text-xs font-medium text-amber-800">Application Recovery</p>
          <h1 className="mt-2 text-2xl font-semibold text-[#103B36]">
            Something went wrong while rendering SmogSync AI
          </h1>
          <p className="mt-3 text-sm text-[#52625F] leading-relaxed">
            {this.state.errorMessage} Your browser-local workspace can be reloaded safely or reset
            to the default Shanti Residential Community demonstration.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2.5 text-sm font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] transition-colors"
            >
              Reload Application
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="px-4 py-2.5 text-sm font-medium bg-white border border-slate-300 text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors"
            >
              Reset Local Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }
}
