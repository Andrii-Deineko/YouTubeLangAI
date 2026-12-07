import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface PlayerErrorBoundaryProps {
  onError: (error: Error) => void;
  fallback?: ReactNode;
  children: ReactNode;
}

interface PlayerErrorBoundaryState {
  hasError: boolean;
}

export class PlayerErrorBoundary extends Component<
  PlayerErrorBoundaryProps,
  PlayerErrorBoundaryState
> {
  public override state: PlayerErrorBoundaryState = {
    hasError: false
  };

  public static getDerivedStateFromError(): PlayerErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, _info: ErrorInfo): void {
    this.props.onError(error);
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
