"use client";

import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { AlertCircle } from "lucide-react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="flex flex-col items-center justify-center gap-16 py-48 text-center">
          <div className="w-48 h-48 rounded-full bg-red-50 flex items-center justify-center">
            <AlertCircle size={24} className="text-red-500" />
          </div>
          <div>
            <p className="text-[15px] font-semibold text-text-primary">Alguna cosa ha fallat</p>
            <p className="text-[13px] text-text-tertiary mt-4">
              {this.state.error?.message || "Error inesperat"}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
          >
            Torna-ho a provar
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
