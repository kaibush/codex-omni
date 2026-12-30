import { lazy, Suspense, type ComponentProps } from "react";

// Keep the diff renderer and its syntax grammars out of ordinary chat messages.
const Diff = lazy(() =>
  import("./GitDiffView").then(({ GitDiffView }) => ({ default: GitDiffView }))
);

export function GitDiffView(props: ComponentProps<typeof Diff>) {
  return (
    <Suspense
      fallback={
        <pre className="git-diff-empty" role="status">
          正在加载差异…
        </pre>
      }
    >
      <Diff {...props} />
    </Suspense>
  );
}
