import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { IconTrashComponent } from '../../shared/components/icon-trash.component';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, startWith, switchMap } from 'rxjs';
import { DiscountProfile } from '../../core/models/discount.model';
import { DiscountService } from '../../core/services/discount.service';
import { BigButtonComponent } from '../../shared/components/big-button.component';
import { SkeletonRowsComponent } from '../../shared/components/skeleton-rows.component';
import { CentsToEurosPipe } from '../../shared/pipes/cents-to-euros.pipe';
import { TourAnchorDirective } from '../../shared/tour/tour-anchor.directive';
import { delayedSkeleton } from '../../shared/utils/delayed-skeleton';

@Component({
  selector: 'app-discount-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconTrashComponent,
    ReactiveFormsModule,
    RouterLink,
    BigButtonComponent,
    SkeletonRowsComponent,
    CentsToEurosPipe,
    TourAnchorDirective,
  ],
  templateUrl: './discount-list.page.html',
})
export class DiscountListPage {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly discountService = inject(DiscountService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected readonly discounts = signal<DiscountProfile[]>([]);
  protected readonly loading = signal(true);
  protected readonly showSkeleton = delayedSkeleton(this.loading);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly deletingId = signal<string | null>(null);

  protected readonly search = this.fb.nonNullable.control('');

  constructor() {
    this.search.valueChanges
      .pipe(
        startWith(''),
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((term) => this.discountService.getAll(term || undefined)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (discounts) => {
          this.discounts.set(discounts);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorMessage.set('Impossible de charger vos remises. Veuillez réessayer.');
        },
      });
  }

  // "Documents": jumps to Mes documents with this discount's devis/factures
  // highlighted (see InvoiceBoardPage.repertoryFilter) rather than
  // hard-filtered, same entry point as CustomerListPage.viewDocuments.
  protected viewDocuments(discount: DiscountProfile): void {
    void this.router.navigate(['/factures'], {
      queryParams: { discountId: discount.id, discountName: discount.name },
    });
  }

  // Soft delete on the backend (see Customer.deletedAt in schema.prisma) —
  // the confirmation spells out what is *not* affected, since "supprimer"
  // next to invoices/statistics is exactly what an artisan worries about.
  protected async deleteDiscount(discount: DiscountProfile): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Supprimer cette remise ?',
      message: `« ${discount.name} » sera retirée de votre catalogue.`,
      details: [
        'Les remises déjà appliquées sur vos devis et factures restent inchangées.',
        "Votre chiffre d'affaires et vos statistiques ne changent pas.",
        "Elle ne vous sera plus proposée lors de la création d'un document.",
        'Cette action ne peut pas être annulée.',
      ],
    });
    if (!confirmed) {
      return;
    }
    this.deletingId.set(discount.id);
    this.discountService.delete(discount.id).subscribe({
      next: () => {
        this.discounts.update((rows) => rows.filter((row) => row.id !== discount.id));
        this.deletingId.set(null);
        this.toast.success('Remise supprimée');
      },
      error: () => {
        this.deletingId.set(null);
        this.toast.error('Impossible de supprimer cette remise. Veuillez réessayer.');
      },
    });
  }
}
