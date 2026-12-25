# `@codex-omni/plugin-sdk` (v0.3.0)

Universal Cordis/VSCode-style IoC Microkernel & Full-Stack Isomorphic Plugin SDK shared between **Codex Omni** (`codex-omni`) and **Codex Omni Studio & Marketplace** (`codex-omni-studio`).

## Core Primitives

- **`EffectScope` (`src/scope.ts`)**: Hierarchical automatic resource disposal for zero-restart hot-swapping.
- **`HookRegistry` (`src/hooks.ts`)**: Priority-ordered `tap`, `waterfall`, and `around` onion middleware pipelines across UI, AI prompts/turns/tools, files, and server routes.
- **`RegionRegistry` (`src/regions.ts`)**: Universal UI region orchestration supporting `contribute` (multi-item slots like Statusbar & Workbench Tabs), `wrap` (higher-order component decorators), and `replace` (`overrides` full module replacement with automatic fault quarantine & built-in fallback).
- **`OmniPluginManifest` (`src/manifest.ts`)**: Zod-validated Schema v3 manifest & Marketplace DTOs.
- **`OmniServices` (`src/services.ts`)**: 16 strongly-typed Client, Server, and AI Runtime IoC service contracts.
- **`OmniKernel` (`src/kernel.ts`)**: Isomorphic runtime managing topological service injection, lazy `activationEvents`, `overrides` conflict suspension/restoration, commands, `/slash` commands, and atomic `hotReloadPlugin()`.
