import type { OmniKernel, StandardRegionId } from "@codex-omni/plugin-sdk";
import * as React from "react";

export function isSafeMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get("safeMode") === "1";
  } catch {
    return false;
  }
}

export interface RegionFaultBoundaryProps {
  regionId: string;
  pluginId: string | null;
  fallback: React.ReactNode;
  onFault?: ((pluginId: string, regionId: string, error: Error) => void) | undefined;
  children: React.ReactNode;
}

interface RegionFaultBoundaryState {
  hasError: boolean;
}

export class RegionFaultBoundary extends React.Component<
  RegionFaultBoundaryProps,
  RegionFaultBoundaryState
> {
  state: RegionFaultBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RegionFaultBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    const { pluginId, regionId, onFault } = this.props;
    if (pluginId && onFault) {
      onFault(pluginId, regionId, error);
    }
  }

  componentDidUpdate(prevProps: RegionFaultBoundaryProps): void {
    if (
      this.state.hasError &&
      (prevProps.pluginId !== this.props.pluginId || prevProps.regionId !== this.props.regionId)
    ) {
      this.setState({ hasError: false });
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface OmniRegionProps<TProps extends object = Record<string, unknown>> {
  kernel: OmniKernel | null;
  regionId: StandardRegionId;
  componentProps?: TProps | undefined;
  fallback: React.ReactNode;
}

export function OmniRegion<TProps extends object = Record<string, unknown>>({
  kernel,
  regionId,
  componentProps,
  fallback
}: OmniRegionProps<TProps>): React.ReactElement {
  const safeMode = isSafeMode();
  const [, forceUpdate] = React.useReducer((x: number) => x + 1, 0);

  React.useEffect(() => {
    if (!kernel || safeMode) return;
    return kernel.regions.subscribe(forceUpdate);
  }, [kernel, safeMode]);

  if (!kernel || safeMode) {
    return <>{fallback}</>;
  }

  const descriptor = kernel.regions.resolveRegion<TProps>(regionId);
  const Component = descriptor.component as React.ComponentType<TProps> | null;
  if (!Component) {
    return <>{fallback}</>;
  }

  const FallbackComp = descriptor.fallbackComponent as React.ComponentType<TProps> | null;
  const effectiveProps = (componentProps ?? {}) as TProps;
  const boundaryFallback = FallbackComp ? <FallbackComp {...effectiveProps} /> : fallback;

  return (
    <RegionFaultBoundary
      regionId={regionId}
      pluginId={descriptor.activeOwnerPluginId}
      fallback={boundaryFallback}
      onFault={(pluginId, faultRegionId, error) => {
        void kernel.reportPluginRenderFault(pluginId, faultRegionId, error);
      }}
    >
      <Component {...effectiveProps} />
    </RegionFaultBoundary>
  );
}
