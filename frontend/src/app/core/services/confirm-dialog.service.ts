import { Injectable, signal } from '@angular/core';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  // Optional bullet list under the message — what happens / what doesn't
  // (e.g. "Vos factures déjà émises ne sont pas modifiées").
  details?: readonly string[];
  confirmLabel?: string;
  cancelLabel?: string;
  // 'danger' for anything destructive (every trash-icon action).
  tone?: 'danger' | 'primary';
}

interface PendingConfirm extends ConfirmDialogOptions {
  resolve: (confirmed: boolean) => void;
}

// App-wide replacement for window.confirm(): same one-line, promise-based
// call site (`if (!(await confirmDialog.confirm({...}))) return;`), but
// rendered as one of this app's own modals (ConfirmDialogComponent, mounted
// once in app.html) instead of the browser's native box — which on
// Capacitor shows a bare, unbranded system alert and can't carry the
// "what this does / doesn't affect" details a deletion needs.
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  private readonly _pending = signal<PendingConfirm | null>(null);
  readonly pending = this._pending.asReadonly();

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    // A second request while one is open settles the first as "cancel" —
    // never leaves a caller's promise hanging forever.
    this._pending()?.resolve(false);
    return new Promise<boolean>((resolve) => {
      this._pending.set({ ...options, resolve });
    });
  }

  settle(confirmed: boolean): void {
    const pending = this._pending();
    if (!pending) {
      return;
    }
    this._pending.set(null);
    pending.resolve(confirmed);
  }
}
