import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { Router } from '@angular/router';
import {
  RedistributionStrategy,
  ServiceLineVisibility,
  WasteSurcharge,
} from '../../../core/models/invoice.model';
import { CatalogFolderRef } from '../../../core/models/catalog-folder.model';
import { DiscountProfile, DiscountType } from '../../../core/models/discount.model';
import { ProductProfile } from '../../../core/models/product.model';
import { ActivityCategory } from '../../../core/models/report.model';
import { ServicePricingMode, ServiceProfile } from '../../../core/models/service.model';
import { Unit } from '../../../core/models/unit.model';
import { CatalogFolderService } from '../../../core/services/catalog-folder.service';
import { ToastService } from '../../../core/services/toast.service';
import { BadgeComponent } from '../../../shared/components/badge.component';
import { BigButtonComponent } from '../../../shared/components/big-button.component';
import { IconCheckComponent } from '../../../shared/components/icon-check.component';
import { IconChevronDownComponent } from '../../../shared/components/icon-chevron-down.component';
import { IconCloseComponent } from '../../../shared/components/icon-close.component';
import { IconEyeComponent } from '../../../shared/components/icon-eye.component';
import { IconEyeOffComponent } from '../../../shared/components/icon-eye-off.component';
import { LineBadgeComponent } from '../../../shared/components/line-badge.component';
import { QuantityWheelPickerComponent } from '../../../shared/components/quantity-wheel-picker.component';
import { CentsToEurosPipe } from '../../../shared/pipes/cents-to-euros.pipe';
import { QuantityLabelPipe } from '../../../shared/pipes/quantity-label.pipe';
import { UnitLabelPipe } from '../../../shared/pipes/unit-label.pipe';
import { TourAnchorDirective } from '../../../shared/tour/tour-anchor.directive';
import { planFeatureLockedMessage } from '../../../shared/utils/plan-error.util';
import { TourService } from '../../../shared/tour/tour.service';
import { computeLineTotalPreviewCents } from '../calculation-preview';
import {
  DiscountTargetOption,
  InvoiceDiscountLineFormComponent,
  InvoiceDiscountLineFormGroup,
} from '../components/invoice-discount-line-form.component';
import {
  InvoiceLineFormComponent,
  InvoiceLineFormGroup,
} from '../components/invoice-line-form.component';
import {
  InvoiceServiceLineFormComponent,
  InvoiceServiceLineFormGroup,
} from '../components/invoice-service-line-form.component';
import { InvoiceDraftStore } from '../invoice-draft.store';

// Phase 1.1-2: buckets a catalog list into its per-dossier groups (an item
// in several folders appears once under each one, matching the picker's own
// "belongs to several at once" semantics) plus whatever has zero folders —
// the flyout renders folders first, then that unassigned tail exactly as
// the flat list worked before this phase. Folders sorted alphabetically,
// same convention as the catalog list pages themselves.
interface FolderGroup<T> {
  folder: CatalogFolderRef;
  items: T[];
}

function groupByFolder<T extends { folders: CatalogFolderRef[] }>(
  items: T[],
): { groups: FolderGroup<T>[]; unassigned: T[] } {
  const groupsByFolderId = new Map<string, FolderGroup<T>>();
  const unassigned: T[] = [];
  for (const item of items) {
    if (item.folders.length === 0) {
      unassigned.push(item);
      continue;
    }
    for (const folder of item.folders) {
      const group = groupsByFolderId.get(folder.id) ?? { folder, items: [] };
      group.items.push(item);
      groupsByFolderId.set(folder.id, group);
    }
  }
  const groups = [...groupsByFolderId.values()].sort((a, b) =>
    a.folder.name.localeCompare(b.folder.name),
  );
  return { groups, unassigned };
}

// Phase 6/13.5 gallery redesign, step 2: two fixed "+" buttons (product,
// service) replace the old always-visible catalog toggle grid and the
// "+ Ligne libre"/"+ Prestation libre" buttons below a running list of big
// forms. Clicking a button opens a small flyout — catalog pick, quick
// create, or a one-off free line — that pushes into the same FormArrays as
// before; every active line/service-line renders as a card that starts
// expanded (the full form, unchanged) and collapses into a compact gallery
// card once "Valider" confirms it, or back out again on click to edit.
// Still seeded from, and continuously synced back into, the shared
// InvoiceDraftStore so the shell's total and preview button reflect this
// step's edits immediately.
const SERVICES_ONLY_VISIBLE_MESSAGE =
  'Sans ligne produit, une prestation reste visible : elle apparaît sur sa propre ligne de la facture.';
// Mirrors the backend DTOs (CreateInvoiceServiceLineDto/DiscountLineDto.name,
// CreateInvoiceLineDto.description).
const LINE_NAME_MAX_LENGTH = 200;
const LINE_DESCRIPTION_MAX_LENGTH = 300;

@Component({
  selector: 'app-invoice-create-lines-step-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    DecimalPipe,
    NgTemplateOutlet,
    BadgeComponent,
    BigButtonComponent,
    IconCheckComponent,
    IconChevronDownComponent,
    IconCloseComponent,
    IconEyeComponent,
    IconEyeOffComponent,
    LineBadgeComponent,
    QuantityWheelPickerComponent,
    CentsToEurosPipe,
    QuantityLabelPipe,
    UnitLabelPipe,
    InvoiceLineFormComponent,
    InvoiceServiceLineFormComponent,
    InvoiceDiscountLineFormComponent,
    TourAnchorDirective,
  ],
  templateUrl: './invoice-create-lines-step.page.html',
})
export class InvoiceCreateLinesStepPage {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly draftStore = inject(InvoiceDraftStore);
  private readonly tourService = inject(TourService);
  private readonly catalogFolderService = inject(CatalogFolderService);
  private readonly toastService = inject(ToastService);

  // Phase 13.5 gallery redesign: which of the three fixed "+" flyouts is
  // open — mutually exclusive, opening one closes the other two.
  protected readonly productPanelOpen = signal(false);
  protected readonly servicePanelOpen = signal(false);
  // Phase 32.
  protected readonly discountPanelOpen = signal(false);

  // The guided tour's 'add-line' step targets these buttons while they're
  // collapsed to their bare "+" circle — its label span is a 0fr grid track
  // at rest (see .fixed-add-button in styles.css) and only opens up on
  // hover or productPanelOpen/servicePanelOpen, neither of which the tour
  // itself triggers. Without this, the tour's spotlight (sized off the
  // button's own getBoundingClientRect — see TourOverlayComponent) only
  // ever highlights the "+" glyph, never the "Ajouter un produit/prestation"
  // label the step's own copy is telling the artisan to look for. Reusing
  // is-open here expands the button to reveal that label WHILE the step is
  // showing, and TourOverlayComponent's keepMeasuringWhileSettling already
  // re-measures for 600ms after every step change — long enough to catch
  // the CSS grid-template-columns transition settling on its wider size.
  protected readonly productButtonTourHighlighted = computed(
    () => this.tourService.currentStep()?.anchorId === 'invoice-add-product-button',
  );
  protected readonly serviceButtonTourHighlighted = computed(
    () => this.tourService.currentStep()?.anchorId === 'invoice-add-service-button',
  );
  protected readonly discountButtonTourHighlighted = computed(
    () => this.tourService.currentStep()?.anchorId === 'invoice-add-discount-button',
  );

  // Holds both "+" buttons open on first mount so their "Ajouter un
  // produit"/"Ajouter une prestation" label is readable before collapsing
  // into the bare "+" circle — same is-open mechanism as the panel-open and
  // tour-highlight states above, just time-driven instead of user-driven.
  // Desktop-only (`sm` breakpoint, matching styles.css's .fixed-add-flyout
  // and this page's own fixed-position container): on a phone the two "+"
  // circles are already a large, obviously-tappable fraction of the
  // viewport (see docs/front/'s mobile-first vision) the way they never
  // are on a 15"+ screen, so there's nothing this reveal explains that the
  // button itself doesn't already — it would just cover the page the
  // artisan just landed on with two expanded pills for no reason.
  protected readonly introExpanded = signal(window.matchMedia('(min-width: 640px)').matches);

  protected readonly lines = this.fb.array<InvoiceLineFormGroup>(
    this.draftStore.lines().map((line) => this.createLineGroup(line)),
  );

  private readonly linesValue = toSignal(this.lines.valueChanges, {
    initialValue: this.lines.getRawValue(),
  });

  protected readonly serviceLines = this.fb.array<InvoiceServiceLineFormGroup>(
    this.draftStore.serviceLines().map((serviceLine) => this.createServiceLineGroup(serviceLine)),
  );

  private readonly serviceLinesValue = toSignal(this.serviceLines.valueChanges, {
    initialValue: this.serviceLines.getRawValue(),
  });

  protected readonly discountLines = this.fb.array<InvoiceDiscountLineFormGroup>(
    this.draftStore
      .discountLines()
      .map((discountLine) => this.createDiscountLineGroup(discountLine)),
  );

  private readonly discountLinesValue = toSignal(this.discountLines.valueChanges, {
    initialValue: this.discountLines.getRawValue(),
  });

  // Phase 13.5 gallery redesign: cards collapsed into their compact gallery
  // form. A group only ever enters this set via collapseLine/collapseService
  // Line ("Valider") — a freshly added line/service-line (catalog pick,
  // quick-create, or free) always starts expanded so the artisan sees the
  // fields they just triggered, never a card they didn't ask to fill.
  // Restored draft lines (navigating back to this step) are the one
  // exception, seeded collapsed below when they already hold valid data.
  protected readonly collapsedLines = signal<ReadonlySet<InvoiceLineFormGroup>>(
    new Set(this.lines.controls.filter((group) => group.valid)),
  );
  protected readonly collapsedServiceLines = signal<ReadonlySet<InvoiceServiceLineFormGroup>>(
    new Set(this.serviceLines.controls.filter((group) => group.valid)),
  );
  protected readonly collapsedDiscountLines = signal<ReadonlySet<InvoiceDiscountLineFormGroup>>(
    new Set(this.discountLines.controls.filter((group) => group.valid)),
  );

  protected readonly lineLabels = computed(() =>
    this.linesValue().map((line, index) => line.description || `Ligne ${index + 1}`),
  );

  // Phase 34: the discount form's "Appliquer sur" picker options — one per
  // current product line/service line, keyed by clientId (stable across
  // FormArray insertions/removals) rather than array index.
  protected readonly lineTargetOptions = computed<DiscountTargetOption[]>(() =>
    this.linesValue().map((line, index) => ({
      clientId: line.clientId ?? '',
      label: line.description || `Ligne ${index + 1}`,
    })),
  );

  protected readonly serviceLineTargetOptions = computed<DiscountTargetOption[]>(() =>
    this.serviceLinesValue().map((serviceLine, index) => ({
      clientId: serviceLine.clientId ?? '',
      label: serviceLine.name || `Prestation ${index + 1}`,
    })),
  );

  // Phase 13.5: which catalog Products/Services have at least one active
  // line — purely a badge/checkmark signal for the flyout's catalog list
  // (see pickProduct/pickService below for why this can no longer double as
  // "which line to remove on a second click": clicking a catalog row now
  // always adds another line, never removes one).
  protected readonly activeProductIds = computed(() => {
    const ids = new Set<string>();
    this.linesValue().forEach((line) => {
      if (line.catalogProductId) {
        ids.add(line.catalogProductId);
      }
    });
    return ids;
  });

  protected readonly activeServiceIds = computed(() => {
    const ids = new Set<string>();
    this.serviceLinesValue().forEach((serviceLine) => {
      if (serviceLine.catalogServiceId) {
        ids.add(serviceLine.catalogServiceId);
      }
    });
    return ids;
  });

  protected readonly activeDiscountIds = computed(() => {
    const ids = new Set<string>();
    this.discountLinesValue().forEach((discountLine) => {
      if (discountLine.catalogDiscountId) {
        ids.add(discountLine.catalogDiscountId);
      }
    });
    return ids;
  });

  // Phase 1.1-2 amendment: Dossiers is Pro+/Premium-only — a downgraded
  // company's items keep their `folders` assignments in the data (nothing
  // here ever clears them), but the flyout falls back to the flat list
  // exactly as it rendered before Phase 1.1-2 until back at Pro+.
  protected readonly dossiersLocked = signal(false);

  // Phase 1.1-2: each flyout browses its catalog by dossier first, orphans
  // (zero folders) below — see groupByFolder above.
  protected readonly groupedProducts = computed(() =>
    this.dossiersLocked()
      ? { groups: [], unassigned: this.draftStore.products() }
      : groupByFolder(this.draftStore.products()),
  );
  protected readonly groupedServices = computed(() =>
    this.dossiersLocked()
      ? { groups: [], unassigned: this.draftStore.services() }
      : groupByFolder(this.draftStore.services()),
  );
  protected readonly groupedDiscounts = computed(() =>
    this.dossiersLocked()
      ? { groups: [], unassigned: this.draftStore.discounts() }
      : groupByFolder(this.draftStore.discounts()),
  );

  // Which folder groups are expanded — shared across all three flyouts
  // (folder ids are global and the three panels are mutually exclusive
  // anyway), collapsed by default so a full catalog doesn't dump every item
  // open at once.
  protected readonly expandedFolderIds = signal<ReadonlySet<string>>(new Set());

  protected toggleFolderExpanded(folderId: string): void {
    const next = new Set(this.expandedFolderIds());
    if (next.has(folderId)) {
      next.delete(folderId);
    } else {
      next.add(folderId);
    }
    this.expandedFolderIds.set(next);
  }

  // Live amount for every current service line, in the same order as
  // serviceLines.controls — reads through InvoiceDraftStore so a
  // PERCENTAGE line's amount always reflects the current base (see
  // InvoiceDraftStore.resolvedServiceAmountCents), not whatever it was
  // computed to at the moment it was toggled on.
  protected readonly serviceLineAmountsCents = computed(() =>
    this.draftStore
      .serviceLines()
      .map((serviceLine) => this.draftStore.resolvedServiceAmountCents(serviceLine)),
  );

  // Same "always reflects the current base, never a stale snapshot" role as
  // serviceLineAmountsCents above, for discount lines.
  protected readonly discountLineAmountsCents = computed(() =>
    this.draftStore
      .discountLines()
      .map((discountLine) => this.draftStore.resolvedDiscountAmountCents(discountLine)),
  );

  // Phase 34: the collapsed gallery card's "Sur : X" badge — null for a
  // discount line with no target (applies to the general total), same
  // stale-target fallback as InvoiceDiscountLineFormComponent.targetLabel.
  protected readonly discountTargetLabels = computed<(string | null)[]>(() =>
    this.discountLinesValue().map((discountLine) => {
      if (discountLine.targetLineClientId) {
        return (
          this.lineTargetOptions().find(
            (option) => option.clientId === discountLine.targetLineClientId,
          )?.label ?? null
        );
      }
      if (discountLine.targetServiceLineClientId) {
        return (
          this.serviceLineTargetOptions().find(
            (option) => option.clientId === discountLine.targetServiceLineClientId,
          )?.label ?? null
        );
      }
      return null;
    }),
  );

  // Live per-line total for the gallery's compact card and expanded-form
  // recap — same preview-only mirror as InvoiceDraftStore.totalsPreview,
  // just broken out per line instead of summed.
  protected readonly lineTotalsCents = computed(() =>
    // FormArray.valueChanges types every field as possibly-undefined
    // (Angular's typed-forms convention — see getRawValue() vs value) even
    // though these nonNullable controls are never actually undefined at
    // runtime; the `??` fallbacks below only satisfy that static typing.
    this.linesValue().map((line) =>
      computeLineTotalPreviewCents({
        unit: line.unit ?? 'SQUARE_METER',
        quantity: line.quantity ?? 0,
        unitPriceCents: Math.round((line.unitPriceEuros ?? 0) * 100),
        wasteSurcharge: line.wasteSurcharge ?? 'NONE',
        packagingQuantity: line.packagingQuantity,
        roundUpToPackaging: line.roundUpToPackaging,
      }),
    ),
  );

  constructor() {
    this.lines.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.keepServiceLinesVisibleWithoutProductLines();
      this.draftStore.setLines(this.lines.getRawValue());
    });
    this.serviceLines.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.keepServiceLinesVisibleWithoutProductLines();
      this.draftStore.setServiceLines(this.serviceLines.getRawValue());
    });
    // A draft restored from storage may predate this rule.
    this.keepServiceLinesVisibleWithoutProductLines();
    this.discountLines.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.draftStore.setDiscountLines(this.discountLines.getRawValue());
    });

    if (this.introExpanded()) {
      const introTimer = setTimeout(() => this.introExpanded.set(false), 3000);
      this.destroyRef.onDestroy(() => clearTimeout(introTimer));
    }

    // Phase 1.1-2 amendment: no folder-specific data is actually needed
    // here (each item's own `folders` array, already embedded on
    // draftStore.products()/services()/discounts(), is what groupByFolder
    // reads) — this call exists purely to detect, via the same 402 the
    // other Dossiers surfaces react to, whether folder grouping should
    // render at all for this company right now. A downgraded company keeps
    // every folder assignment in the data untouched; this just falls back
    // to the flat list the flyouts always had before Phase 1.1-2.
    this.catalogFolderService
      .getAllCached()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {},
        error: (error: unknown) => {
          if (planFeatureLockedMessage(error)) {
            this.dossiersLocked.set(true);
          }
        },
      });
  }

  private createLineGroup(initial?: {
    clientId?: string;
    description: string;
    unit: Unit;
    quantity: number;
    unitPriceEuros: number;
    wasteSurcharge: WasteSurcharge;
    packagingQuantity: number | null;
    roundUpToPackaging: boolean;
    productCode: string | null;
    productId?: string | null;
    catalogProductId?: string | null;
    saveAsNewProduct?: boolean;
    showUnitDetail?: boolean;
    showBillingDetail?: boolean;
    activityCategory?: ActivityCategory | null;
  }): InvoiceLineFormGroup {
    const group: InvoiceLineFormGroup = this.fb.nonNullable.group({
      // Phase 34: a stable identity for this line, independent of its
      // FormArray position — see InvoiceLineDraft.clientId.
      clientId: this.fb.nonNullable.control(initial?.clientId ?? crypto.randomUUID()),
      description: this.fb.nonNullable.control(initial?.description ?? '', [
        Validators.required,
        Validators.maxLength(LINE_DESCRIPTION_MAX_LENGTH),
      ]),
      unit: this.fb.nonNullable.control<Unit>(initial?.unit ?? 'SQUARE_METER', Validators.required),
      quantity: this.fb.nonNullable.control(initial?.quantity ?? 0, [
        Validators.required,
        Validators.min(0.001),
      ]),
      unitPriceEuros: this.fb.nonNullable.control(initial?.unitPriceEuros ?? 0, [
        Validators.required,
        Validators.min(0),
      ]),
      wasteSurcharge: this.fb.nonNullable.control<WasteSurcharge>(
        initial?.wasteSurcharge ?? 'NONE',
      ),
      // Phase 8.5: freehand packaging info for this line — see
      // InvoiceLineFormComponent for the "arrondir au conditionnement" toggle.
      packagingQuantity: this.fb.control<number | null>(initial?.packagingQuantity ?? null, [
        Validators.min(0.001),
      ]),
      roundUpToPackaging: this.fb.nonNullable.control(initial?.roundUpToPackaging ?? true),
      // Freehand product reference (e.g. "UC204850"), same soft-snapshot
      // spirit as packagingQuantity above.
      productCode: this.fb.control<string | null>(initial?.productCode ?? null, [
        Validators.maxLength(50),
      ]),
      // Soft reference to the catalog Product this line was toggled on
      // from — see InvoiceLineDraft.productId.
      productId: this.fb.control<string | null>(initial?.productId ?? null),
      // UI-only: whether to save this line as a new catalog Product on
      // submit — never sent as-is to the invoice-creation request (see
      // submit() below), mirrors the customer step's saveAsNewCustomer.
      saveAsNewProduct: this.fb.nonNullable.control(initial?.saveAsNewProduct ?? false),
      // Phase 13.5, UI-only: see InvoiceLineDraft.catalogProductId.
      catalogProductId: this.fb.control<string | null>(initial?.catalogProductId ?? null),
      // Phase 15: not rendered by this step's own template — set from the
      // preview step (see InvoiceDraftStore.toggleLineDetail) and carried
      // through here only so this step's own valueChanges->setLines() sync
      // (see the constructor) never clobbers it back to the default.
      showUnitDetail: this.fb.nonNullable.control(initial?.showUnitDetail ?? true),
      showBillingDetail: this.fb.nonNullable.control(initial?.showBillingDetail ?? true),
      // Phase 17: UI-only carry-through, not rendered by this step's own
      // template — see InvoiceLineDraft.activityCategory.
      activityCategory: this.fb.control<ActivityCategory | null>(initial?.activityCategory ?? null),
    });
    this.saveToCatalogWhenToggledOn(group, group.controls.saveAsNewProduct, () =>
      this.syncProductToCatalog(group),
    );
    return group;
  }

  // Phase 13.5 gallery redesign: the "+ Ligne ponctuelle" flyout entry — a
  // blank card, not tied to any catalog Product, same as today's
  // "Enregistrer ce produit" checkbox inside the expanded form for an
  // artisan who wants a one-off charge without polluting their catalog.
  protected addFreeLine(): void {
    this.lines.push(this.createLineGroup());
    this.syncAllServiceLineWeights();
    this.productPanelOpen.set(false);
  }

  // Phase 11/13.5: catalog-driven invoicing. Toggling on a catalog Product
  // prefills everything the invoice line needs except quantity (the one
  // field the artisan still normally types) — same "autofill, not a lock"
  // rule as every other soft catalog reference in this app: the pushed line
  // stays fully editable afterwards. `quantity` is left at 0 (invalid)
  // rather than defaulted to 1, so an artisan can never submit a catalog
  // line without having actually looked at the quantity field.
  //
  // Everything else about this line is already known — so unlike a free
  // line, it goes straight into the compact gallery card instead of opening
  // the full form (see the quantity mini-input on that card). quantity is
  // marked touched right away so the global invalid-field highlight (see
  // styles.css) turns that mini-input red immediately, rather than waiting
  // for a blur/submit the artisan has no other reason to trigger here.
  private addProductFromCatalog(product: ProductProfile): void {
    // Only the first line for a given catalog Product stays "linked" to it
    // (catalogProductId set) — a second pick of the same product prefills
    // an independent line instead, since only one line can ever be the
    // thing the "Se mettra à jour dans votre catalogue" toggle updates in place
    // (see persistFreeEntities in InvoiceDraftStore, which fires one update
    // request per distinct catalogProductId). Leaving it unlinked here means
    // InvoiceLineFormComponent.isCatalogLinked() is false on it, so it reads
    // — and, if saved, behaves — as a fresh line that creates a new catalog
    // entry rather than colliding with the first one's update.
    const alreadyLinked = this.activeProductIds().has(product.id);
    const group = this.createLineGroup({
      description: product.name,
      unit: product.unit,
      quantity: 0,
      unitPriceEuros: product.priceCents / 100,
      wasteSurcharge: 'NONE',
      packagingQuantity: product.packagingQuantity ? Number(product.packagingQuantity) : null,
      roundUpToPackaging: true,
      productCode: product.code,
      productId: product.id,
      catalogProductId: alreadyLinked ? null : product.id,
      activityCategory: product.activityCategory,
    });
    this.lines.push(group);
    this.syncAllServiceLineWeights();
    group.controls.quantity.markAsTouched();
    this.collapsedLines.update((set) => new Set(set).add(group));
  }

  protected removeLine(index: number): void {
    const group = this.lines.at(index);
    this.playLineOut(this.morphId(group), () => {
      // Re-finds the group's own current index rather than trusting the
      // closed-over `index` — another line can finish its own removeAt
      // (synchronous) while this one is still mid-`lineOut`, shifting every
      // index after it.
      const currentIndex = this.lines.controls.indexOf(group);
      if (currentIndex === -1) {
        return;
      }
      const removedClientId = group.controls.clientId.value;
      this.lines.removeAt(currentIndex);
      this.syncAllServiceLineWeights();
      this.uncollapseLine(group);
      // Phase 34: a discount targeting this line would otherwise keep a
      // clientId matching nothing — resolvedDiscountAmountCents/
      // buildInvoiceRequest already fall back gracefully to the general total
      // in that case, but clearing it here keeps the form's own "Appliquer
      // sur" selection from silently pointing at a line that no longer exists.
      this.clearDiscountTargetsReferencing(removedClientId, 'targetLineClientId');
    });
  }

  // `lineOut` (docs/design-system.md): the exit counterpart to `anim-line-in`
  // — fade + downward slide + scale-down, played on the outgoing row before
  // `onDone` (the actual FormArray removal) runs, instead of an instant
  // disappearance. Uses `element.animate()` directly (matching `cardMorph`'s
  // own WAAPI technique) rather than a CSS class + `transitionend` listener,
  // for the same `.finished`-promise reliability reasoning. Reduced motion
  // and a missing/already-detached element both skip straight to `onDone`.
  // `lineOut`, follow-up (2026-08-31): fade+slide+scale alone left the
  // outgoing row's full-height layout box in place for the whole 250ms,
  // then the actual FormArray removal (in `onDone`) collapsed it to zero
  // in a single frame — a visible "snap" right after the smooth part
  // finished. Animating `maxHeight` (with `overflow: hidden`) down to 0 in
  // the same keyframes closes the row's own box in lockstep with the fade,
  // so there's nothing left to snap by the time `onDone` runs. The
  // remaining rows still use `gap-6`/`gap-4` (flex/grid, not margin) on
  // their shared container — `gap` is applied uniformly between every
  // pair of children and can't be shrunk for one child in isolation via
  // CSS alone, so a small (one `gap` unit) snap remains once the row is
  // actually removed from the DOM. Meaningfully smaller than before (a
  // fixed ~16-24px gap vs. the row's full former height), not a complete
  // fix — a real per-sibling FLIP reflow would close that residual too,
  // but that's explicitly out of scope (see this phase's own non-goal).
  private playLineOut(morphId: string, onDone: () => void): void {
    const el = document.querySelector<HTMLElement>(`[data-morph-id="${morphId}"]`);
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDone();
      return;
    }
    const startHeight = el.getBoundingClientRect().height;
    el.style.overflow = 'hidden';
    const animation = el.animate(
      [
        { opacity: 1, transform: 'translateY(0) scale(1)', maxHeight: `${startHeight}px` },
        { opacity: 0, transform: 'translateY(8px) scale(0.97)', maxHeight: '0px' },
      ],
      { duration: 250, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' },
    );
    animation.finished.then(onDone).catch(onDone);
  }

  // Phase 13.5: the catalog flyout's entry point for a Product row — always
  // adds another line (never removes one; that's the card's own "Supprimer"
  // button, see removeLine). Picking the same product twice in a row means
  // two lines, same as picking two different products — a checkmark badge
  // (see activeProductIds) still shows the product has at least one active
  // line, but clicking it again is never interpreted as "undo that". Closes
  // the flyout right after, matching addFreeLine/addFreeServiceLine: an
  // artisan who wants a second unit reopens the "+" button, they don't get
  // it for free by the flyout staying open.
  protected pickProduct(product: ProductProfile): void {
    this.addProductFromCatalog(product);
    this.closePanels();
  }

  private createServiceLineGroup(initial?: {
    clientId?: string;
    serviceId: string | null;
    name: string;
    description: string;
    amountEuros: number;
    visibility: ServiceLineVisibility;
    redistributionStrategy: RedistributionStrategy;
    weights: number[];
    pricingMode?: ServicePricingMode;
    percentageBasisPoints?: number | null;
    catalogServiceId?: string | null;
    saveAsNewService?: boolean;
    activityCategory?: ActivityCategory | null;
  }): InvoiceServiceLineFormGroup {
    const group = this.fb.nonNullable.group({
      // Phase 34: same stable-identity role as createLineGroup's clientId.
      clientId: this.fb.nonNullable.control(initial?.clientId ?? crypto.randomUUID()),
      serviceId: this.fb.control<string | null>(initial?.serviceId ?? null),
      name: this.fb.nonNullable.control(initial?.name ?? '', [
        Validators.required,
        Validators.maxLength(LINE_NAME_MAX_LENGTH),
      ]),
      description: this.fb.nonNullable.control(initial?.description ?? ''),
      amountEuros: this.fb.nonNullable.control(initial?.amountEuros ?? 0, [
        Validators.required,
        Validators.min(0),
      ]),
      visibility: this.fb.nonNullable.control<ServiceLineVisibility>(
        initial?.visibility ?? 'VISIBLE',
      ),
      redistributionStrategy: this.fb.nonNullable.control<RedistributionStrategy>(
        initial?.redistributionStrategy ?? 'EQUAL',
      ),
      weights: this.fb.array<FormControl<number>>(
        (initial?.weights ?? []).map((weight) =>
          this.fb.nonNullable.control(weight, [Validators.required, Validators.min(0)]),
        ),
      ),
      pricingMode: this.fb.nonNullable.control<ServicePricingMode>(initial?.pricingMode ?? 'FIXED'),
      percentageBasisPoints: this.fb.control<number | null>(initial?.percentageBasisPoints ?? null),
      // Phase 13.5, UI-only: see InvoiceServiceLineDraft.catalogServiceId.
      catalogServiceId: this.fb.control<string | null>(initial?.catalogServiceId ?? null),
      // UI-only: whether to save/update this line's catalog Service on
      // submit — never sent as-is to the invoice-creation request, mirrors
      // the product line's saveAsNewProduct.
      saveAsNewService: this.fb.nonNullable.control(initial?.saveAsNewService ?? false),
      // Phase 17: UI-only carry-through — see InvoiceServiceLineDraft.activityCategory.
      activityCategory: this.fb.control<ActivityCategory | null>(initial?.activityCategory ?? null),
    });
    this.syncServiceLineWeights(group);
    this.syncServiceLinePricingValidators(group);
    group.controls.pricingMode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncServiceLinePricingValidators(group));
    this.saveToCatalogWhenToggledOn(group, group.controls.saveAsNewService, () =>
      this.syncServiceToCatalog(group),
    );
    return group;
  }

  // A PERCENTAGE line's real amount comes from percentageBasisPoints, not
  // amountEuros (see InvoiceDraftStore.resolvedServiceAmountCents) — swap
  // which of the two carries the "must be a positive value" validator so
  // switching mode can't leave a stale, unvalidated field that would
  // silently resolve to a €0 line (amountEuros just isn't sent when
  // PERCENTAGE, and percentageBasisPoints defaults to null).
  private syncServiceLinePricingValidators(group: InvoiceServiceLineFormGroup): void {
    const amountEuros = group.controls.amountEuros;
    const percentageBasisPoints = group.controls.percentageBasisPoints;
    if (group.controls.pricingMode.value === 'PERCENTAGE') {
      amountEuros.clearValidators();
      percentageBasisPoints.setValidators([Validators.required, Validators.min(1)]);
    } else {
      amountEuros.setValidators([Validators.required, Validators.min(0)]);
      percentageBasisPoints.clearValidators();
    }
    amountEuros.updateValueAndValidity({ emitEvent: false });
    percentageBasisPoints.updateValueAndValidity({ emitEvent: false });
  }

  // Keeps a service line's `weights` FormArray sized to exactly the current
  // number of invoice lines — one weight input per line, in order — so the
  // form is always ready to submit a WEIGHTED redistribution even though the
  // weight inputs are only shown once that strategy is picked (see
  // InvoiceServiceLineFormComponent).
  private syncServiceLineWeights(group: InvoiceServiceLineFormGroup): void {
    const weights = group.controls.weights;
    while (weights.length < this.lines.length) {
      weights.push(this.fb.nonNullable.control(1, [Validators.required, Validators.min(0)]));
    }
    while (weights.length > this.lines.length) {
      weights.removeAt(weights.length - 1);
    }
  }

  private syncAllServiceLineWeights(): void {
    this.serviceLines.controls.forEach((group) => this.syncServiceLineWeights(group));
  }

  // Phase 13.5 gallery redesign: the "+ Prestation libre" flyout entry — a
  // blank card, never tied to a catalog Service.
  protected addFreeServiceLine(): void {
    this.serviceLines.push(this.createServiceLineGroup());
    this.servicePanelOpen.set(false);
  }

  // Phase 11/13.5: same catalog prefill as addProductFromCatalog above, for
  // a Service — visibility (and, for FIXED pricing, the amount) come
  // straight from the catalog entry, still fully editable afterwards. A
  // PERCENTAGE service's amount is never copied here — it's recomputed live
  // from percentageBasisPoints instead (see InvoiceDraftStore.resolved
  // ServiceAmountCents), matching "computed at build time, not typed per
  // invoice". Same "already known, straight to the card" treatment as
  // addProductFromCatalog — a catalog Service is already valid the moment
  // it's picked (name/amount both prefilled), so there's no reason to make
  // the artisan open the full form just to see it.
  private addServiceFromCatalog(service: ServiceProfile): void {
    // Same "only the first pick stays linked" rule as addProductFromCatalog
    // above, for the same reason: persistFreeEntities fires one update
    // request per distinct catalogServiceId, so a second line for the same
    // Service must create a new one instead of racing the first line's
    // update.
    const alreadyLinked = this.activeServiceIds().has(service.id);
    const group = this.createServiceLineGroup({
      serviceId: service.id,
      name: service.name,
      description: service.description ?? '',
      amountEuros: service.pricingMode === 'FIXED' ? (service.priceCents ?? 0) / 100 : 0,
      visibility: service.defaultVisibility,
      redistributionStrategy: 'EQUAL',
      weights: [],
      pricingMode: service.pricingMode,
      percentageBasisPoints: service.percentageBasisPoints,
      catalogServiceId: alreadyLinked ? null : service.id,
      activityCategory: service.activityCategory,
    });
    this.serviceLines.push(group);
    this.collapsedServiceLines.update((set) => new Set(set).add(group));
  }

  // The gallery card's always-visible visibility toggle (see
  // invoice-create-lines-step.page.html) — flips VISIBLE/REDISTRIBUTED
  // directly, without expanding the card. REDISTRIBUTED always lands on
  // EQUAL by default (already synced to one weight per line, see
  // syncServiceLineWeights) — a WEIGHTED split is still reachable by
  // expanding the card, but most margin-hiding needs nothing more than this.
  protected toggleServiceLineVisibility(group: InvoiceServiceLineFormGroup): void {
    const control = group.controls.visibility;
    if (control.value === 'VISIBLE' && this.lines.length === 0) {
      this.toastService.info(SERVICES_ONLY_VISIBLE_MESSAGE, 'center');
      return;
    }
    control.setValue(control.value === 'VISIBLE' ? 'REDISTRIBUTED' : 'VISIBLE');
  }

  // A services-only invoice (no product line) is legitimate, but a
  // REDISTRIBUTED service line would then have nothing to fold into — the
  // backend rejects it (ManualModeFieldsConsistency). Rather than blocking
  // the artisan at "Voir l'aperçu", flip such lines back to VISIBLE the
  // moment the last product line disappears (or a REDISTRIBUTED catalog
  // service is picked first), with a one-line explanation. Idempotent: the
  // nested valueChanges this triggers finds nothing left to flip.
  private keepServiceLinesVisibleWithoutProductLines(): void {
    if (this.lines.length > 0) {
      return;
    }
    const redistributed = this.serviceLines.controls.filter(
      (group) => group.controls.visibility.value === 'REDISTRIBUTED',
    );
    if (redistributed.length === 0) {
      return;
    }
    redistributed.forEach((group) => group.controls.visibility.setValue('VISIBLE'));
    this.toastService.info(SERVICES_ONLY_VISIBLE_MESSAGE, 'center');
  }

  protected removeServiceLine(index: number): void {
    const group = this.serviceLines.at(index);
    this.playLineOut(this.morphId(group), () => {
      const currentIndex = this.serviceLines.controls.indexOf(group);
      if (currentIndex === -1) {
        return;
      }
      const removedClientId = group.controls.clientId.value;
      this.serviceLines.removeAt(currentIndex);
      this.uncollapseServiceLine(group);
      // Phase 34: same stale-target cleanup as removeLine above.
      this.clearDiscountTargetsReferencing(removedClientId, 'targetServiceLineClientId');
    });
  }

  private clearDiscountTargetsReferencing(
    clientId: string,
    field: 'targetLineClientId' | 'targetServiceLineClientId',
  ): void {
    for (const group of this.discountLines.controls) {
      if (group.controls[field].value === clientId) {
        group.controls[field].setValue(null);
      }
    }
  }

  // Phase 13.5: same flyout entry point as pickProduct, for a Service —
  // always adds another line and closes the flyout.
  protected pickService(service: ServiceProfile): void {
    this.addServiceFromCatalog(service);
    this.closePanels();
  }

  private createDiscountLineGroup(initial?: {
    clientId?: string;
    discountId: string | null;
    name: string;
    discountType?: DiscountType;
    fixedAmountEuros: number;
    percentageBasisPoints?: number | null;
    catalogDiscountId?: string | null;
    saveAsNewDiscount?: boolean;
    targetLineClientId?: string | null;
    targetServiceLineClientId?: string | null;
  }): InvoiceDiscountLineFormGroup {
    const group = this.fb.nonNullable.group({
      // Same stable-identity role as createLineGroup's clientId.
      clientId: this.fb.nonNullable.control(initial?.clientId ?? crypto.randomUUID()),
      discountId: this.fb.control<string | null>(initial?.discountId ?? null),
      name: this.fb.nonNullable.control(initial?.name ?? '', [
        Validators.required,
        Validators.maxLength(LINE_NAME_MAX_LENGTH),
      ]),
      discountType: this.fb.nonNullable.control<DiscountType>(initial?.discountType ?? 'FIXED'),
      fixedAmountEuros: this.fb.nonNullable.control(initial?.fixedAmountEuros ?? 0, [
        Validators.required,
        Validators.min(0),
      ]),
      percentageBasisPoints: this.fb.control<number | null>(initial?.percentageBasisPoints ?? null),
      // Phase 32, UI-only: see InvoiceDiscountLineDraft.catalogDiscountId.
      catalogDiscountId: this.fb.control<string | null>(initial?.catalogDiscountId ?? null),
      // UI-only: whether to save/update this line's catalog Discount on
      // submit — never sent as-is to the invoice-creation request, mirrors
      // the service line's saveAsNewService.
      saveAsNewDiscount: this.fb.nonNullable.control(initial?.saveAsNewDiscount ?? false),
      // Phase 34, UI-only: see InvoiceDiscountLineDraft.targetLineClientId/
      // targetServiceLineClientId.
      targetLineClientId: this.fb.control<string | null>(initial?.targetLineClientId ?? null),
      targetServiceLineClientId: this.fb.control<string | null>(
        initial?.targetServiceLineClientId ?? null,
      ),
    });
    this.syncDiscountLinePricingValidators(group);
    group.controls.discountType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncDiscountLinePricingValidators(group));
    this.saveToCatalogWhenToggledOn(group, group.controls.saveAsNewDiscount, () =>
      this.syncDiscountToCatalog(group),
    );
    return group;
  }

  // Same "swap which of the two carries the required validator" rule as
  // syncServiceLinePricingValidators above.
  private syncDiscountLinePricingValidators(group: InvoiceDiscountLineFormGroup): void {
    const fixedAmountEuros = group.controls.fixedAmountEuros;
    const percentageBasisPoints = group.controls.percentageBasisPoints;
    if (group.controls.discountType.value === 'PERCENTAGE') {
      fixedAmountEuros.clearValidators();
      percentageBasisPoints.setValidators([Validators.required, Validators.min(1)]);
    } else {
      fixedAmountEuros.setValidators([Validators.required, Validators.min(0)]);
      percentageBasisPoints.clearValidators();
    }
    fixedAmountEuros.updateValueAndValidity({ emitEvent: false });
    percentageBasisPoints.updateValueAndValidity({ emitEvent: false });
  }

  // Phase 32 gallery redesign: the "+ Nouvelle remise" flyout entry — a
  // blank card, never tied to a catalog Discount.
  protected addFreeDiscountLine(): void {
    this.discountLines.push(this.createDiscountLineGroup());
    this.discountPanelOpen.set(false);
  }

  // Same "only the first pick stays linked" rule as addProductFromCatalog/
  // addServiceFromCatalog above, for the same reason: persistFreeEntities
  // fires one update request per distinct catalogDiscountId.
  private addDiscountFromCatalog(discount: DiscountProfile): void {
    const alreadyLinked = this.activeDiscountIds().has(discount.id);
    const group = this.createDiscountLineGroup({
      discountId: discount.id,
      name: discount.name,
      discountType: discount.discountType,
      fixedAmountEuros:
        discount.discountType === 'FIXED' ? (discount.fixedAmountCents ?? 0) / 100 : 0,
      percentageBasisPoints: discount.percentageBasisPoints,
      catalogDiscountId: alreadyLinked ? null : discount.id,
    });
    this.discountLines.push(group);
    this.collapsedDiscountLines.update((set) => new Set(set).add(group));
  }

  protected removeDiscountLine(index: number): void {
    const group = this.discountLines.at(index);
    this.playLineOut(this.morphId(group), () => {
      const currentIndex = this.discountLines.controls.indexOf(group);
      if (currentIndex === -1) {
        return;
      }
      this.discountLines.removeAt(currentIndex);
      this.uncollapseDiscountLine(group);
    });
  }

  // Same flyout entry point as pickProduct/pickService, for a Discount —
  // always adds another line and closes the flyout.
  protected pickDiscount(discount: DiscountProfile): void {
    this.addDiscountFromCatalog(discount);
    this.closePanels();
  }

  protected collapseDiscountLine(group: InvoiceDiscountLineFormGroup): void {
    if (group.invalid) {
      group.markAllAsTouched();
      return;
    }
    this.syncDiscountToCatalog(group);
    this.morphCard(
      this.morphId(group),
      () => {
        this.collapsedDiscountLines.update((set) => new Set(set).add(group));
      },
      true,
    );
  }

  protected expandDiscountLine(group: InvoiceDiscountLineFormGroup): void {
    this.morphCard(
      this.morphId(group),
      () => {
        this.collapsedDiscountLines.update((set) => {
          const next = new Set(set);
          next.delete(group);
          return next;
        });
      },
      false,
    );
  }

  protected isDiscountLineCollapsed(group: InvoiceDiscountLineFormGroup): boolean {
    return this.collapsedDiscountLines().has(group);
  }

  private uncollapseDiscountLine(group: InvoiceDiscountLineFormGroup): void {
    if (!this.collapsedDiscountLines().has(group)) {
      return;
    }
    this.collapsedDiscountLines.update((set) => {
      const next = new Set(set);
      next.delete(group);
      return next;
    });
  }

  // Phase 13.5 gallery redesign: opening one flyout closes the other two, so
  // only one catalog list is ever open at a time.
  protected toggleProductPanel(): void {
    this.servicePanelOpen.set(false);
    this.discountPanelOpen.set(false);
    this.productPanelOpen.update((open) => !open);
  }

  protected toggleServicePanel(): void {
    this.productPanelOpen.set(false);
    this.discountPanelOpen.set(false);
    this.servicePanelOpen.update((open) => !open);
  }

  protected toggleDiscountPanel(): void {
    this.productPanelOpen.set(false);
    this.servicePanelOpen.set(false);
    this.discountPanelOpen.update((open) => !open);
  }

  protected closePanels(): void {
    this.productPanelOpen.set(false);
    this.servicePanelOpen.set(false);
    this.discountPanelOpen.set(false);
  }

  // Mode rapide's immediate catalog saves (see
  // InvoiceDraftStore.saveProductToCatalog): tapping "Enregistrer dans le
  // catalogue" on a line that's already complete saves it right away; on an
  // incomplete one, the line's own "Valider" does (collapse* above), and
  // every later "Valider" pushes the line's edits to that catalog entry.
  // Deliberately not tied to this page's lifetime: an artisan who swipes
  // away mid-request still gets the save — the store links the new id to
  // the draft line itself (by clientId) in case this form is already gone.
  private saveToCatalogWhenToggledOn(
    group: object,
    toggle: FormControl<boolean>,
    sync: () => void,
  ): void {
    toggle.valueChanges
      .pipe(
        filter((on) => on),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => sync());
  }

  // Groups with a save in flight → whether another sync was requested
  // meanwhile (re-run once it lands, so a create is never doubled).
  private readonly catalogSavesInFlight = new WeakMap<object, boolean>();

  private runCatalogSave(
    group: object,
    save$: Observable<string | null>,
    onSaved: (id: string) => void,
    rerun: () => void,
  ): void {
    if (this.catalogSavesInFlight.has(group)) {
      this.catalogSavesInFlight.set(group, true);
      return;
    }
    this.catalogSavesInFlight.set(group, false);
    save$.subscribe((id) => {
      const rerunRequested = this.catalogSavesInFlight.get(group);
      this.catalogSavesInFlight.delete(group);
      if (id) {
        onSaved(id);
      }
      if (rerunRequested) {
        rerun();
      }
    });
  }

  private syncProductToCatalog(group: InvoiceLineFormGroup): void {
    const c = group.controls;
    const complete =
      c.description.valid &&
      c.unitPriceEuros.valid &&
      c.productCode.valid &&
      c.packagingQuantity.valid;
    if (!c.saveAsNewProduct.value || !complete) {
      return;
    }
    this.runCatalogSave(
      group,
      this.draftStore.saveProductToCatalog(group.getRawValue()),
      (id) => {
        if (!c.catalogProductId.value) {
          group.patchValue({ catalogProductId: id, productId: c.productId.value ?? id });
        }
        this.draftStore.linkLineToCatalog(c.clientId.value, id);
      },
      () => this.syncProductToCatalog(group),
    );
  }

  private syncServiceToCatalog(group: InvoiceServiceLineFormGroup): void {
    const c = group.controls;
    const complete = c.name.valid && c.amountEuros.valid && c.percentageBasisPoints.valid;
    if (!c.saveAsNewService.value || !complete) {
      return;
    }
    this.runCatalogSave(
      group,
      this.draftStore.saveServiceToCatalog(group.getRawValue()),
      (id) => {
        if (!c.catalogServiceId.value) {
          group.patchValue({ catalogServiceId: id, serviceId: c.serviceId.value ?? id });
        }
        this.draftStore.linkServiceLineToCatalog(c.clientId.value, id);
      },
      () => this.syncServiceToCatalog(group),
    );
  }

  private syncDiscountToCatalog(group: InvoiceDiscountLineFormGroup): void {
    const c = group.controls;
    const complete = c.name.valid && c.fixedAmountEuros.valid && c.percentageBasisPoints.valid;
    if (!c.saveAsNewDiscount.value || !complete) {
      return;
    }
    this.runCatalogSave(
      group,
      this.draftStore.saveDiscountToCatalog(group.getRawValue()),
      (id) => {
        if (!c.catalogDiscountId.value) {
          group.patchValue({ catalogDiscountId: id, discountId: c.discountId.value ?? id });
        }
        this.draftStore.linkDiscountLineToCatalog(c.clientId.value, id);
      },
      () => this.syncDiscountToCatalog(group),
    );
  }

  // cardMorph (design-system.md): a real FLIP transition between a card's
  // full-form and compact-gallery states, in both directions ("Valider"
  // collapses, clicking a compact card re-expands it). Distorting a card
  // with `transform: scale()` stretches its border/radius/shadow/text
  // non-uniformly and reads as cheap — this instead measures the outgoing
  // card's actual on-screen rect, then pins the incoming card (already laid
  // out at its own real resting size) at that exact rect the instant it
  // mounts, and animates real width/height/position back to its own rect.
  // Content never distorts because the box's real dimensions are what's
  // animating, not a stretched snapshot. morphIds gives every line/
  // service-line group a stable DOM hook (data-morph-id) that survives the
  // swap between the expanded-form template and the compact-card template,
  // since nothing else ties the two together.
  private readonly morphIds = new WeakMap<object, string>();

  protected morphId(group: object): string {
    let id = this.morphIds.get(group);
    if (!id) {
      id = `morph-${Math.random().toString(36).slice(2)}`;
      this.morphIds.set(group, id);
    }
    return id;
  }

  // Phase 13.5 gallery redesign: "Valider" on an expanded card — collapses
  // it into its compact gallery form once it actually holds valid data,
  // otherwise surfaces the same validation errors the full form already
  // knows how to show (markAllAsTouched), same pattern as submit() below.
  protected collapseLine(group: InvoiceLineFormGroup): void {
    if (group.invalid) {
      group.markAllAsTouched();
      return;
    }
    this.syncProductToCatalog(group);
    this.morphCard(
      this.morphId(group),
      () => {
        this.collapsedLines.update((set) => new Set(set).add(group));
      },
      true,
    );
  }

  protected expandLine(group: InvoiceLineFormGroup): void {
    this.morphCard(
      this.morphId(group),
      () => {
        this.collapsedLines.update((set) => {
          const next = new Set(set);
          next.delete(group);
          return next;
        });
      },
      false,
    );
  }

  protected isLineCollapsed(group: InvoiceLineFormGroup): boolean {
    return this.collapsedLines().has(group);
  }

  private uncollapseLine(group: InvoiceLineFormGroup): void {
    if (!this.collapsedLines().has(group)) {
      return;
    }
    this.collapsedLines.update((set) => {
      const next = new Set(set);
      next.delete(group);
      return next;
    });
  }

  protected collapseServiceLine(group: InvoiceServiceLineFormGroup): void {
    if (group.invalid) {
      group.markAllAsTouched();
      return;
    }
    this.syncServiceToCatalog(group);
    this.morphCard(
      this.morphId(group),
      () => {
        this.collapsedServiceLines.update((set) => new Set(set).add(group));
      },
      true,
    );
  }

  protected expandServiceLine(group: InvoiceServiceLineFormGroup): void {
    this.morphCard(
      this.morphId(group),
      () => {
        this.collapsedServiceLines.update((set) => {
          const next = new Set(set);
          next.delete(group);
          return next;
        });
      },
      false,
    );
  }

  protected isServiceLineCollapsed(group: InvoiceServiceLineFormGroup): boolean {
    return this.collapsedServiceLines().has(group);
  }

  private uncollapseServiceLine(group: InvoiceServiceLineFormGroup): void {
    if (!this.collapsedServiceLines().has(group)) {
      return;
    }
    this.collapsedServiceLines.update((set) => {
      const next = new Set(set);
      next.delete(group);
      return next;
    });
  }

  // Measures the outgoing card's rect, runs `commit` (the state flip that
  // swaps which of the two templates renders), then — once Angular has
  // mounted the replacement but before the browser paints it — pins that
  // replacement at the outgoing rect and animates it to its own natural
  // rect (see playCardMorph). Skipped under prefers-reduced-motion
  // (design-system.md's motion rules: resolve straight to `commit`'s
  // result) and whenever there's no outgoing element to measure — e.g. a
  // catalog pick that starts collapsed with no expanded form ever having
  // existed (see addProductFromCatalog/addServiceFromCatalog), which just
  // keeps its plain anim-line-in fade-in instead.
  private morphCard(morphId: string, commit: () => void, isCollapse: boolean): void {
    const outgoingEl = document.querySelector<HTMLElement>(`[data-morph-id="${morphId}"]`);
    const fromRect = outgoingEl?.getBoundingClientRect() ?? null;

    commit();

    if (!fromRect || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    afterNextRender(
      {
        mixedReadWrite: () => {
          const incomingEl = document.querySelector<HTMLElement>(`[data-morph-id="${morphId}"]`);
          if (incomingEl) {
            this.playCardMorph(incomingEl, fromRect, isCollapse);
          }
        },
      },
      { injector: this.injector },
    );
  }

  // The FLIP itself: `el` is already laid out at its real resting rect (by
  // Angular + CSS grid) the moment this runs — read that as `to`, then pin
  // `el` at `from`'s position/size via inline styles and let the Web
  // Animations API carry it back to `to`. Vertical (top/height) resolves
  // first, horizontal (left/width) second (the 0.55 offset), with a light
  // spring overshoot on the settle — the same texture as a native sheet or
  // card transition, not a linear resize. Real width/height/position
  // animate here, never `transform: scale`, so the card's own border/
  // radius/shadow never stretch.
  //
  // That alone leaves the text/inputs inside looking disconnected though —
  // a plain block child's width defaults to filling its parent, so
  // `.morph-content` would keep stretching to match `el`'s own
  // still-animating width and never look like it's shrinking on its own.
  // Pinning it to `to.width` up front (`overflow: hidden` on `el` clips the
  // brief mismatch while `el` is still far from that size) gives it a
  // *stable* base size for the whole animation, and — collapsing only,
  // where the content really did just get smaller — a uniform `scale()` on
  // top of that stable base (never non-uniform scaleX/scaleY, which is
  // what stretches text) makes it visibly shrink in lockstep with the box.
  // Expanding skips the content scale: the form's fields are already
  // correctly laid out at their final width the whole time, so growing the
  // box around them (revealed via the same overflow: hidden) is enough —
  // scaling already-correct fields would just be motion for its own sake.
  private playCardMorph(el: HTMLElement, from: DOMRect, isCollapse: boolean): void {
    const to = el.getBoundingClientRect();
    const previousStyle = el.getAttribute('style');

    // `el` is about to leave the grid/flex flow (`position: fixed` below)
    // for the whole animation — without something else holding its slot
    // open, the container closes that gap immediately (every sibling
    // shifts to fill it), then reopens it just as abruptly the moment `el`
    // lands back in flow at the end. A same-size, invisible placeholder
    // takes over `el`'s exact slot for the duration instead, so every
    // sibling's layout stays completely still while `el` is the one thing
    // visibly moving — removed the instant `el` resumes its normal
    // position, at exactly the rect the placeholder was already holding.
    const placeholder = document.createElement('div');
    placeholder.style.width = `${to.width}px`;
    placeholder.style.height = `${to.height}px`;
    placeholder.style.visibility = 'hidden';
    placeholder.setAttribute('aria-hidden', 'true');
    el.before(placeholder);

    Object.assign(el.style, {
      position: 'fixed',
      margin: '0',
      zIndex: '30',
      overflow: 'hidden',
      top: `${from.top}px`,
      left: `${from.left}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
    });

    const restore = (): void => {
      placeholder.remove();
      if (previousStyle) {
        el.setAttribute('style', previousStyle);
      } else {
        el.removeAttribute('style');
      }
    };

    // A spring/overshoot easing applied as a single top-level `options.
    // easing` warps the *whole* 0–1 timeline non-linearly (that's the whole
    // point of an overshoot curve — it races past 1 before settling back),
    // which blows straight through the offset: 0.55 boundary early and
    // starts the horizontal move mid-vertical-phase. Setting `easing` on
    // each keyframe instead scopes it to that keyframe's own segment
    // (spec'd, local progress only) — the vertical phase (0–55%) and
    // horizontal phase (55–100%) each get their own clean spring, and stay
    // sequential instead of bleeding into each other. A gentler overshoot
    // (1.15 vs. the more common 1.56) reads as a smooth settle rather than
    // a bounce.
    const duration = 540;
    const spring = 'cubic-bezier(0.33, 1.15, 0.5, 1)';
    const animation = el.animate(
      [
        {
          top: `${from.top}px`,
          left: `${from.left}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
          boxShadow: '0 20px 40px -12px rgb(74 50 34 / 0.25)',
          easing: spring,
        },
        {
          top: `${to.top}px`,
          left: `${from.left}px`,
          width: `${from.width}px`,
          height: `${to.height}px`,
          offset: 0.55,
          boxShadow: '0 20px 40px -12px rgb(74 50 34 / 0.18)',
          easing: spring,
        },
        {
          top: `${to.top}px`,
          left: `${to.left}px`,
          width: `${to.width}px`,
          height: `${to.height}px`,
          boxShadow: '0 4px 14px -4px rgb(74 50 34 / 0.16)',
        },
      ],
      { duration, fill: 'forwards' },
    );

    const content = el.querySelector<HTMLElement>('.morph-content');
    let contentAnimation: Animation | null = null;
    let previousContentStyle: string | null = null;
    if (content) {
      previousContentStyle = content.getAttribute('style');
      content.style.width = `${to.width}px`;

      if (isCollapse) {
        // How much bigger the content looked inside the outgoing rect than
        // it will once settled — derived from the actual area ratio (not a
        // fixed guess) so a short one-line card and a long multi-field form
        // each get a scale matching how dramatic their own resize really
        // is, clamped so neither a tiny nor a huge difference ever looks
        // absurd.
        const areaRatio = (from.width * from.height) / (to.width * to.height);
        const startScale = Math.min(Math.max(Math.sqrt(areaRatio), 1.15), 1.6);
        content.style.transformOrigin = 'top center';
        contentAnimation = content.animate(
          [{ transform: `scale(${startScale})`, easing: spring }, { transform: 'scale(1)' }],
          { duration, fill: 'forwards' },
        );
      }
    }

    // Content stays pinned exactly as long as the box is animating —
    // whether or not it also got its own scale animation above, it must
    // only let go of its temporary width once `el` itself has settled,
    // never on its own separate (and, when there's no scale animation,
    // otherwise-immediate) timer.
    const cleanup = (): void => {
      restore();
      animation.cancel();
      if (content) {
        if (previousContentStyle) {
          content.setAttribute('style', previousContentStyle);
        } else {
          content.removeAttribute('style');
        }
        contentAnimation?.cancel();
      }
    };

    animation.finished.then(cleanup).catch(cleanup);
  }

  protected back(): void {
    this.router.navigate(['/factures/nouvelle/rapide/client']);
  }

  // Phase 15: this step no longer creates the invoice itself — "Créer la
  // facture" only exists on the mandatory preview screen now (see
  // InvoiceCreatePreviewStepPage). This button's job is just to validate
  // what's here and hand off to it, same checks submit() used to run
  // before persisting.
  protected goToPreview(): void {
    const blockingReason = this.previewBlockingReason();
    if (blockingReason) {
      this.lines.markAllAsTouched();
      this.serviceLines.markAllAsTouched();
      this.discountLines.markAllAsTouched();
      this.toastService.error(blockingReason);
      return;
    }

    // Make sure the store has this step's very latest values before
    // navigating away — valueChanges already keeps it in sync, but this
    // removes any doubt about subscription timing, and the FormArrays
    // themselves are gone once InvoiceCreateLinesStepPage is destroyed.
    this.draftStore.setLines(this.lines.getRawValue());
    this.draftStore.setServiceLines(this.serviceLines.getRawValue());
    this.draftStore.setDiscountLines(this.discountLines.getRawValue());
    this.router.navigate(['/factures/nouvelle/rapide/apercu']);
  }

  // The most specific thing standing between the artisan and the preview,
  // in the order they'd fix it — one precise sentence beats a catch-all
  // "something is incomplete" on a long form.
  private previewBlockingReason(): string | null {
    if (this.draftStore.customer().customerName.trim().length === 0) {
      return 'Ajoutez le nom du client avant de voir l’aperçu.';
    }
    const tooLongLine = this.lines.controls.findIndex((group) =>
      group.controls.description.hasError('maxlength'),
    );
    if (tooLongLine !== -1) {
      return `La description de la ligne ${tooLongLine + 1} est trop longue (${LINE_DESCRIPTION_MAX_LENGTH} caractères max).`;
    }
    const tooLongService = this.serviceLines.controls.findIndex((group) =>
      group.controls.name.hasError('maxlength'),
    );
    if (tooLongService !== -1) {
      return `Le nom de la prestation ${tooLongService + 1} est trop long (${LINE_NAME_MAX_LENGTH} caractères max).`;
    }
    const tooLongDiscount = this.discountLines.controls.findIndex((group) =>
      group.controls.name.hasError('maxlength'),
    );
    if (tooLongDiscount !== -1) {
      return `Le nom de la remise ${tooLongDiscount + 1} est trop long (${LINE_NAME_MAX_LENGTH} caractères max).`;
    }
    if (this.lines.invalid || this.serviceLines.invalid || this.discountLines.invalid) {
      return 'Complétez ou supprimez les lignes incomplètes avant de voir l’aperçu.';
    }
    if (!this.draftStore.canPreview()) {
      return 'Ajoutez au moins une ligne ou une prestation visible avant de voir l’aperçu.';
    }
    return null;
  }
}
