import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { IconTrashComponent } from '../../shared/components/icon-trash.component';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { combineLatest, debounceTime, distinctUntilChanged, startWith, switchMap } from 'rxjs';
import { CustomerSearchResult, CustomerSortBy } from '../../core/models/customer.model';
import { CustomerService } from '../../core/services/customer.service';
import { BadgeComponent } from '../../shared/components/badge.component';
import { BigButtonComponent } from '../../shared/components/big-button.component';
import { SkeletonRowsComponent } from '../../shared/components/skeleton-rows.component';
import { TourAnchorDirective } from '../../shared/tour/tour-anchor.directive';
import { delayedSkeleton } from '../../shared/utils/delayed-skeleton';

// Phase 14.5: sort options shown in the dropdown, in this order.
const SORT_OPTIONS: ReadonlyArray<{ value: CustomerSortBy; label: string }> = [
  { value: 'alphabetique', label: 'Alphabétique' },
  { value: 'derniereFacture', label: 'Dernière facture' },
  { value: 'dernierDevis', label: 'Dernier devis' },
  { value: 'dateCreation', label: 'Date de création' },
];

@Component({
  selector: 'app-customer-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconTrashComponent,
    ReactiveFormsModule,
    RouterLink,
    BadgeComponent,
    BigButtonComponent,
    SkeletonRowsComponent,
    TourAnchorDirective,
    DatePipe,
  ],
  templateUrl: './customer-list.page.html',
})
export class CustomerListPage {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly customerService = inject(CustomerService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected readonly customers = signal<CustomerSearchResult[]>([]);
  protected readonly loading = signal(true);
  protected readonly showSkeleton = delayedSkeleton(this.loading);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly deletingId = signal<string | null>(null);

  protected readonly search = this.fb.nonNullable.control('');
  protected readonly sortBy = this.fb.nonNullable.control<CustomerSortBy>('alphabetique');
  protected readonly sortOptions = SORT_OPTIONS;

  constructor() {
    combineLatest([
      this.search.valueChanges.pipe(startWith(''), debounceTime(300), distinctUntilChanged()),
      this.sortBy.valueChanges.pipe(startWith(this.sortBy.value)),
    ])
      .pipe(
        switchMap(([term, sortBy]) => this.customerService.getAll(term || undefined, sortBy)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (customers) => {
          this.customers.set(customers);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorMessage.set('Impossible de charger vos clients. Veuillez réessayer.');
        },
      });
  }

  // "Documents": jumps to Mes documents with this client's devis/factures
  // highlighted (see InvoiceBoardPage.highlightedClientId) rather than
  // hard-filtered, so the artisan can still see the rest of the list while
  // spotting this client's rows at a glance.
  protected viewDocuments(customer: CustomerSearchResult): void {
    void this.router.navigate(['/factures'], {
      queryParams: { clientId: customer.id, clientName: customer.name },
    });
  }

  // Soft delete on the backend (see Customer.deletedAt in schema.prisma) —
  // the confirmation spells out what is *not* affected, since "supprimer"
  // next to invoices/statistics is exactly what an artisan worries about.
  protected async deleteCustomer(customer: CustomerSearchResult): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Supprimer ce client ?',
      message: `« ${customer.name} » sera retiré de votre liste de clients.`,
      details: [
        'Les devis et factures déjà créés pour ce client restent intacts, PDF compris.',
        "Votre chiffre d'affaires et vos statistiques ne changent pas.",
        "Il ne vous sera plus proposé lors de la création d'un document.",
        'Cette action ne peut pas être annulée.',
      ],
    });
    if (!confirmed) {
      return;
    }
    this.deletingId.set(customer.id);
    this.customerService.delete(customer.id).subscribe({
      next: () => {
        this.customers.update((rows) => rows.filter((row) => row.id !== customer.id));
        this.deletingId.set(null);
        this.toast.success('Client supprimé');
      },
      error: () => {
        this.deletingId.set(null);
        this.toast.error('Impossible de supprimer ce client. Veuillez réessayer.');
      },
    });
  }
}
