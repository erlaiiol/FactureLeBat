import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { IconTrashComponent } from '../../shared/components/icon-trash.component';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, startWith, switchMap } from 'rxjs';
import { ProductProfile } from '../../core/models/product.model';
import { ProductService } from '../../core/services/product.service';
import { BadgeComponent } from '../../shared/components/badge.component';
import { BigButtonComponent } from '../../shared/components/big-button.component';
import { SkeletonRowsComponent } from '../../shared/components/skeleton-rows.component';
import { CentsToEurosPipe } from '../../shared/pipes/cents-to-euros.pipe';
import { UnitLabelPipe } from '../../shared/pipes/unit-label.pipe';
import { TourAnchorDirective } from '../../shared/tour/tour-anchor.directive';
import { delayedSkeleton } from '../../shared/utils/delayed-skeleton';
import { SourcingPanelComponent } from '../invoice-create/components/sourcing-panel.component';

@Component({
  selector: 'app-product-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconTrashComponent,
    ReactiveFormsModule,
    RouterLink,
    BigButtonComponent,
    BadgeComponent,
    SkeletonRowsComponent,
    CentsToEurosPipe,
    UnitLabelPipe,
    TourAnchorDirective,
    SourcingPanelComponent,
  ],
  templateUrl: './product-list.page.html',
})
export class ProductListPage {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly productService = inject(ProductService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected readonly products = signal<ProductProfile[]>([]);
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
        switchMap((term) => this.productService.getAll(term || undefined)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (products) => {
          this.products.set(products);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorMessage.set('Impossible de charger vos produits. Veuillez réessayer.');
        },
      });
  }

  // "Documents": jumps to Mes documents with this product's devis/factures
  // highlighted (see InvoiceBoardPage.repertoryFilter) rather than
  // hard-filtered, same entry point as CustomerListPage.viewDocuments.
  protected viewDocuments(product: ProductProfile): void {
    void this.router.navigate(['/factures'], {
      queryParams: { productId: product.id, productName: product.name },
    });
  }

  // Soft delete on the backend (see Customer.deletedAt in schema.prisma) —
  // the confirmation spells out what is *not* affected, since "supprimer"
  // next to invoices/statistics is exactly what an artisan worries about.
  protected async deleteProduct(product: ProductProfile): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Supprimer ce produit ?',
      message: `« ${product.name} » sera retiré de votre catalogue.`,
      details: [
        "Les devis et factures qui l'utilisent restent intacts, PDF compris.",
        "Votre chiffre d'affaires, vos statistiques et vos marges passées ne changent pas.",
        "Il ne vous sera plus proposé lors de la création d'un document.",
        ...(product.code ? [`Sa référence « ${product.code} » redevient disponible.`] : []),
        'Cette action ne peut pas être annulée.',
      ],
    });
    if (!confirmed) {
      return;
    }
    this.deletingId.set(product.id);
    this.productService.delete(product.id).subscribe({
      next: () => {
        this.products.update((rows) => rows.filter((row) => row.id !== product.id));
        this.deletingId.set(null);
        this.toast.success('Produit supprimé');
      },
      error: () => {
        this.deletingId.set(null);
        this.toast.error('Impossible de supprimer ce produit. Veuillez réessayer.');
      },
    });
  }
}
