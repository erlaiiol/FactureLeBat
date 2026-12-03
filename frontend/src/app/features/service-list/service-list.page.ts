import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { IconTrashComponent } from '../../shared/components/icon-trash.component';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, startWith, switchMap } from 'rxjs';
import { ServiceProfile } from '../../core/models/service.model';
import { ServiceCatalogService } from '../../core/services/service-catalog.service';
import { BadgeComponent } from '../../shared/components/badge.component';
import { BigButtonComponent } from '../../shared/components/big-button.component';
import { SkeletonRowsComponent } from '../../shared/components/skeleton-rows.component';
import { CentsToEurosPipe } from '../../shared/pipes/cents-to-euros.pipe';
import { TourAnchorDirective } from '../../shared/tour/tour-anchor.directive';
import { delayedSkeleton } from '../../shared/utils/delayed-skeleton';

@Component({
  selector: 'app-service-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconTrashComponent,
    ReactiveFormsModule,
    RouterLink,
    BigButtonComponent,
    BadgeComponent,
    SkeletonRowsComponent,
    CentsToEurosPipe,
    TourAnchorDirective,
  ],
  templateUrl: './service-list.page.html',
})
export class ServiceListPage {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly serviceCatalogService = inject(ServiceCatalogService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected readonly services = signal<ServiceProfile[]>([]);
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
        switchMap((term) => this.serviceCatalogService.getAll(term || undefined)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (services) => {
          this.services.set(services);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorMessage.set('Impossible de charger vos prestations. Veuillez réessayer.');
        },
      });
  }

  // "Documents": jumps to Mes documents with this service's devis/factures
  // highlighted (see InvoiceBoardPage.repertoryFilter) rather than
  // hard-filtered, same entry point as CustomerListPage.viewDocuments.
  protected viewDocuments(service: ServiceProfile): void {
    void this.router.navigate(['/factures'], {
      queryParams: { serviceId: service.id, serviceName: service.name },
    });
  }

  // Soft delete on the backend (see Customer.deletedAt in schema.prisma) —
  // the confirmation spells out what is *not* affected, since "supprimer"
  // next to invoices/statistics is exactly what an artisan worries about.
  protected async deleteService(service: ServiceProfile): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Supprimer cette prestation ?',
      message: `« ${service.name} » sera retirée de votre catalogue.`,
      details: [
        "Les devis et factures qui l'utilisent restent intacts, PDF compris.",
        "Votre chiffre d'affaires, vos statistiques et vos marges passées ne changent pas.",
        "Elle ne vous sera plus proposée lors de la création d'un document.",
        ...(service.code ? [`Sa référence « ${service.code} » redevient disponible.`] : []),
        'Cette action ne peut pas être annulée.',
      ],
    });
    if (!confirmed) {
      return;
    }
    this.deletingId.set(service.id);
    this.serviceCatalogService.delete(service.id).subscribe({
      next: () => {
        this.services.update((rows) => rows.filter((row) => row.id !== service.id));
        this.deletingId.set(null);
        this.toast.success('Prestation supprimée');
      },
      error: () => {
        this.deletingId.set(null);
        this.toast.error('Impossible de supprimer cette prestation. Veuillez réessayer.');
      },
    });
  }
}
