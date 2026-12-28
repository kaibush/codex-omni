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
  /** Optional host layout frame applied ONLY when a non-builtin plugin replaces this region. */
  wrapReplacement?: (children: React.ReactNode, pluginId: string | null) => React.ReactNode;
}

export function useRegionRevision(kernel: OmniKernel | null) {
  return React.useSyncExternalStore(
    React.useCallback((notify) => kernel?.regions.subscribe(notify) ?? (() => {}), [kernel]),
    () => kernel?.regions.getRevision() ?? 0,
    () => 0
  );
}

export function OmniRegion<TProps extends object = Record<string, unknown>>({
  kernel,
  regionId,
  componentProps,
  fallback,
  wrapReplacement
}: OmniRegionProps<TProps>): React.ReactElement {
  const safeMode = isSafeMode();
  const revision = useRegionRevision(safeMode ? null : kernel);

  React.useEffect(() => {
    if (!kernel || safeMode) return;
    void kernel.triggerActivationEvent(`onRegion:${regionId}`);
  }, [kernel, regionId, safeMode]);

  const descriptor = React.useMemo(() => {
    if (!kernel || safeMode) return null;
    void revision;
    return kernel.regions.resolveRegion<TProps & { __fallback?: React.ReactNode }>(regionId);
  }, [kernel, regionId, revision, safeMode]);

  if (!kernel || safeMode || !descriptor || !descriptor.component) {
    return <>{fallback}</>;
  }

  const isBuiltinOwner = Boolean(descriptor.activeOwnerPluginId?.startsWith("@omni-builtin/"));
  if (isBuiltinOwner && descriptor.activeWrapperPluginIds.length === 0) {
    return <>{fallback}</>;
  }

  const Component = descriptor.component as React.ComponentType<
    TProps & { __fallback?: React.ReactNode }
  >;
  const effectiveProps = (componentProps ?? {}) as TProps & { __fallback?: React.ReactNode };
  const renderProps = isBuiltinOwner
    ? { ...effectiveProps, __fallback: fallback }
    : effectiveProps;

  const activePluginId = isBuiltinOwner
    ? (descriptor.activeWrapperPluginIds[descriptor.activeWrapperPluginIds.length - 1] ??
      descriptor.activeOwnerPluginId)
    : descriptor.activeOwnerPluginId;

  const content = (
    <RegionFaultBoundary
      key={activePluginId}
      regionId={regionId}
      pluginId={activePluginId}
      fallback={fallback}
      onFault={(pluginId, faultRegionId, error) => {
        void kernel.reportPluginRenderFault(pluginId, faultRegionId, error);
      }}
    >
      <Component {...renderProps} />
    </RegionFaultBoundary>
  );

  if (!isBuiltinOwner && wrapReplacement) {
    return <>{wrapReplacement(content, activePluginId)}</>;
  }

  return content;
}
