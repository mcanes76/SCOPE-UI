/**
 * The contract between the SCOPE shell and its applications.
 *
 * An application provides a manifest (what the shell needs to list and load
 * it) and receives a ShellApi (the only way it talks back to the shell).
 * Applications import types from this file and nothing else from src/shell.
 */
import type { ComponentType } from 'react';
import type { AppViewTransfer } from '../shared/appView';
import type { HealthLevel } from '../shared/status';

export interface ScopeAppManifest {
  /** Stable id, used in the URL: /apps/<id>. */
  id: string;
  /** Label in the navigation. */
  name: string;
  /** Sort position in the navigation. Lower comes first; ties sort by name. */
  order?: number;
  /** Category color for the icon. Not a status color. */
  identityColor: string;
  icon: ComponentType<{ className?: string }>;
  /** Optional data-only entry used until the first visit. Apps without it mount immediately. */
  loadMonitor?: () => Promise<{ default: ComponentType<ScopeAppProps> }>;
  /** Full UI, retained after the first visit. */
  load: () => Promise<{ default: ComponentType<ScopeAppProps> }>;
}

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
  confirm(options: ConfirmOptions): Promise<boolean>;
}
