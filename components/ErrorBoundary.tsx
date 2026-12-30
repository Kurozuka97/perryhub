'use client'
import { Component, ReactNode } from 'react'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error?: Error
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback
      }
      return (
        <div className="app-shell fixed inset-0 flex items-center justify-center p-6">
          <div
            role="alert"
            className="glass-panel w-full max-w-sm rounded-[28px] p-6 text-center shadow-tv-lg"
          >
            <span
              aria-hidden="true"
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-[18px] border border-[#FF453A]/30 bg-[#FF453A]/15 text-[24px] font-bold text-[#FF8A80]"
            >
              !
            </span>
            <h2 className="mt-4 text-[22px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
              Something went wrong
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-white/55">
              An unexpected error occurred. Refresh to get back to your shelf.
            </p>
            <button
              onClick={() => window.location.reload()}
              type="button"
              className="btn-primary press mt-5 w-full text-[14.5px]"
            >
              Refresh page
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
