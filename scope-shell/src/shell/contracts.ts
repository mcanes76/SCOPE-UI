/**
 * The contract between the SCOPE shell and its applications.
 *
 * An application provides a manifest (what the shell needs to list and load
 * it). React views receive ShellApi directly. Embedded pages use the bridge.
 * Applications import types from this file and nothing else from src/shell.
 */
import type { ComponentType } from 'react';
import type { ChangedResource } from '../api/dataChanges';
import type { AppViewTransfer } from '../shared/appView';
import type { HealthLevel } from '../shared/status';

export type AppLoader = () => Promise<{ default: ComponentType<ScopeAppProps> }>;

interface ManifestBase {
  /** Stable id, used in the URL: /apps/<id>. */
  id: string;
  /** Label in the navigation. */
  name: string;
  /** Sort position in the navigation. Lower comes first; ties sort by name. */
  order?: number;
  /** Category color for the icon. Not a status color. */
  identityColor: string;
  icon?: ComponentType<{ className?: string }>;
  /** Optional data-only entry used until the first visit. Apps without it mount immediately. */
  loadMonitor?: AppLoader;
}

export interface ReactAppManifest extends ManifestBase {
  hosting?: 'react';
  icon: ComponentType<{ className?: string }>;
  /** Full UI, retained after the first visit. */
  load: AppLoader;
}

export interface EmbeddedAppManifest extends ManifestBase {
  hosting: 'embedded';
  /** Trusted entry URL. Relative paths resolve against the deployment base. */
  url: string;
  /** Disable only for legacy pages without a SCOPE integration. */
  bridge?: boolean;
  /** Only these resource names may be exchanged over the bridge. */
  resources?: readonly ChangedResource[];
}

export type ScopeAppManifest = ReactAppManifest | EmbeddedAppManifest;

export interface ScopeAppProps {
  shell: ShellApi;
  viewTransfer?: AppViewTransfer;
}

export interface AppStatus {
  level: HealthLevel;
  /** Most recent successful resource update in milliseconds since the epoch. */
  dataUpdatedAt?: number;
  /** One line shown under the app name in the status pane. */
  summary: string;
  /** Key/value rows shown in the status pane. */
  details?: Record<string, string | number>;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
}

export type EventSeverity = 'info' | 'warning' | 'error';

export interface ShellApi {
  /** Publish this application's status to the status pane and the nav. */
  setStatus(status: AppStatus): void;
  /** Add a line to the shell's recent activity list. */
  logEvent(text: string, severity?: EventSeverity): void;
  /** Show the shell's confirmation dialog. Resolves true if the user confirms. */
  confirm(options: ConfirmOptions, signal?: AbortSignal): Promise<boolean>;
}
