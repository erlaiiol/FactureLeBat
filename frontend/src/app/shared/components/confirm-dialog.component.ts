import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import {
  ConfirmDialogOptions,
  ConfirmDialogService,
} from '../../core/services/confirm-dialog.service';
import { BigButtonComponent } from './big-button.component';
import { IconTrashComponent } from './icon-trash.component';
import { ModalMorphComponent } from './modal-morph.component';

// Renders ConfirmDialogService's pending request — mounted once in app.html.
@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BigButtonComponent, IconTrashComponent, ModalMorphComponent],
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    <app-modal-morph
      [open]="confirmDialog.pending() !== null"
      [ariaLabel]="displayed()?.title"
      panelClass="flex w-full max-w-md flex-col gap-4 rounded-2xl bg-surface p-6 shadow-2xl"
      (backdropClose)="confirmDialog.settle(false)"
    >
      @if (displayed(); as dialog) {
        <div class="flex items-start gap-3">
          @if (dialog.tone !== 'primary') {
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-subtle text-danger"
            >
              <app-icon-trash [size]="20" />
            </span>
          }
          <h2 class="font-heading pt-1.5 text-lg font-bold tracking-wide text-ink uppercase">
            {{ dialog.title }}
          </h2>
        </div>
        <p class="text-ink">{{ dialog.message }}</p>
        @if (dialog.details?.length) {
          <ul class="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-soft">
            @for (detail of dialog.details; track detail) {
              <li>{{ detail }}</li>
            }
          </ul>
        }
        <app-big-button
          [variant]="dialog.tone === 'primary' ? 'primary' : 'danger'"
          (click)="confirmDialog.settle(true)"
          data-testid="confirm-dialog-confirm"
        >
          {{ dialog.confirmLabel ?? 'Supprimer' }}
        </app-big-button>
        <button
          type="button"
          (click)="confirmDialog.settle(false)"
          class="text-center text-sm font-medium text-ink-soft hover:underline"
          data-testid="confirm-dialog-cancel"
        >
          {{ dialog.cancelLabel ?? 'Annuler' }}
        </button>
      }
    </app-modal-morph>
  `,
})
export class ConfirmDialogComponent {
  protected readonly confirmDialog = inject(ConfirmDialogService);

  // Kept after the request settles so the panel's text doesn't blank out
  // during modalMorph's close animation — same pattern as
  // InvoiceDueDateModalComponent.displayedInvoice.
  protected readonly displayed = signal<ConfirmDialogOptions | null>(null);

  constructor() {
    effect(() => {
      const pending = this.confirmDialog.pending();
      if (pending) {
        this.displayed.set(pending);
      }
    });
  }

  protected onEscape(): void {
    this.confirmDialog.settle(false);
  }
}
