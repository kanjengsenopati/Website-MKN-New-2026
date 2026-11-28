import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi gangguan tak terduga pada aplikasi.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F4] text-[#1C1B18] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl p-8">
            <p className="text-xs font-mono text-[#9A6B3F] mb-2">Pemulihan Sistem</p>
            <h1 className="font-display text-3xl font-semibold mb-3">
              Terjadi kendala saat memuat tampilan
            </h1>
            <p className="text-sm text-[#666159] mb-6 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#9A6B3F] text-white text-sm font-medium rounded-lg hover:bg-[#7D5530] transition-colors"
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
