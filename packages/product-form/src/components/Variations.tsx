'use client';
import * as React from 'react';
import DynamicVariationInput from './DynamicVariationInput';
import { useFieldArray, useWatch } from 'react-hook-form';
import { useMerchiFormContext } from '../context/MerchiProductFormProvider';
import { productHasGroups } from '../utils/products';
import {
  displayQuantity,
  groupIndexFromVariationName,
  withQuantityAdjustedDisplayCosts,
} from '../utils/quantityAdjustedCosts';
import { shouldHideSingleOptionSelection } from '../utils/singleOptionVariation';
import {
  clampVariationColumns,
  variationLayoutSpan,
} from '../utils/variationLayout';
import { variationPlacesAfterGroups } from '../utils/variationPlacement';

interface Props {
  containerClass?: string;
  columns?: number;
  disabled?: boolean;
  name?: string;
  keyName?: string;
  /** Set to show only independent fields on one side of the group block. */
  placeAfterGroups?: boolean;
}

function getSelectedOptionIds(variations: any[]): Set<number> {
  const ids = new Set<number>();
  for (const variation of variations) {
    const { value } = variation;
    if (!value) continue;
    String(value).split(',').forEach((id: string) => {
      const parsed = parseInt(id.trim(), 10);
      if (!isNaN(parsed)) ids.add(parsed);
    });
  }
  return ids;
}

function asLayoutSpan(value: unknown): number | null | undefined {
  if (value == null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function layoutSpanForVariation(
  variation: any,
  product: any,
): number | null | undefined {
  const direct = asLayoutSpan(variation?.variationField?.layoutSpan);
  if (direct != null) return direct;
  const id = Number(variation?.variationField?.id);
  if (!Number.isFinite(id)) return direct;
  const fields = [
    ...(product?.independentVariationFields || []),
    ...(product?.groupVariationFields || []),
  ];
  const field = fields.find((item: any) => Number(item?.id) === id);
  return asLayoutSpan(field?.layoutSpan);
}

function isDynamicVariationVisible(
  variation: any,
  selectedOptionIds: Set<number>,
): boolean {
  const selectedBy: any[] = variation?.variationField?.selectedBy;
  if (!selectedBy || selectedBy.length === 0) return true;
  return selectedBy.some((opt: any) => opt.id && selectedOptionIds.has(opt.id));
}

function Variations({
  containerClass,
  columns,
  disabled,
  name = 'variations',
  keyName = 'variationArrayFieldId',
  placeAfterGroups,
}: Props) {
  const { control, hookForm, pricingRules, product } = useMerchiFormContext();
  const { watch } = hookForm;
  const { fields } = useFieldArray({ control, keyName, name });
  const groupIndex = groupIndexFromVariationName(name);
  const hasGroups = productHasGroups(product);
  const watchedQuantity = useWatch({
    control,
    name:
      groupIndex != null
        ? `variationsGroups.${groupIndex}.quantity`
        : 'quantity',
    disabled: groupIndex == null && hasGroups,
  });
  const watchedGroups = useWatch({
    control,
    name: 'variationsGroups',
    disabled: groupIndex != null || !hasGroups,
  });
  const quantity = displayQuantity({
    groupIndex,
    groupQuantity: watchedQuantity,
    groups: watchedGroups,
    jobQuantity: watchedQuantity,
    hasGroups,
  });
  const currentVariations: any[] = watch(name) || [];
  // Group fields can be gated by independent options (and vice versa is rare).
  // Mirror the server: group selected_options = group.variations + job.variations.
  const independentVariations: any[] =
    name === 'variations' ? [] : watch('variations') || [];
  const selectedOptionIds = getSelectedOptionIds([
    ...independentVariations,
    ...currentVariations,
  ]);
  const columnCount = clampVariationColumns(
    columns ??
      (name === 'variations'
        ? product?.independentVariationColumns
        : product?.groupVariationColumns),
  );
  if (!fields.length) return null;
  const matchesPlacement = (variation: any) => {
    if (placeAfterGroups == null || name !== 'variations') return true;
    return variationPlacesAfterGroups(variation, product) === placeAfterGroups;
  };
  const anyOnThisSide = fields.some((fieldItem: any, index: number) => matchesPlacement({
    variationField: fieldItem.variationField ?? currentVariations[index]?.variationField,
  }));
  if (!anyOnThisSide) return null;
  // One column keeps the fields in the parent stack. A grid wrapper would
  // still take a flex slot when every field is hidden.
  const gridStyle: React.CSSProperties = columnCount > 1
    ? { ['--merchi-variation-columns' as string]: String(columnCount) }
    : { display: 'contents' };
  return (
    <div
      className="merchi-embed-form_variation-grid"
      style={gridStyle}
    >
      {fields.map((fieldItem: any, index: number) => {
        const current = currentVariations[index];
        // Field-array items are the source of truth for variationField /
        // selectableOptions. Watched values can omit those after a value-only
        // update; never let that strip metadata or the input tree crashes and
        // the form collapses.
        const variation = {
          ...fieldItem,
          value: current?.value ?? fieldItem.value,
          variationFiles: current?.variationFiles ?? fieldItem.variationFiles,
          onceOffCost: current?.onceOffCost ?? fieldItem.onceOffCost,
          unitCost: current?.unitCost ?? fieldItem.unitCost,
          cost: current?.cost ?? fieldItem.cost,
          selectableOptions:
            current?.selectableOptions ?? fieldItem.selectableOptions,
          variationField: fieldItem.variationField ?? current?.variationField,
        };
        if (!matchesPlacement(variation) || !isDynamicVariationVisible(variation, selectedOptionIds)) {
          return null;
        }
        const pricedVariation = withQuantityAdjustedDisplayCosts(
          variation,
          pricingRules,
          quantity
        );
        const hideSelection = shouldHideSingleOptionSelection(pricedVariation);
        const span = variationLayoutSpan(
          layoutSpanForVariation(pricedVariation, product),
          columnCount,
        );
        return (
          <fieldset
            className={hideSelection ? undefined : containerClass}
            key={fieldItem[keyName]}
            name={`${name}[${index}]`}
            hidden={hideSelection}
            style={hideSelection ? undefined : { gridColumn: `span ${span}` }}
          >
            <DynamicVariationInput
              disabled={disabled}
              index={index}
              name={name}
              selectedOptionIds={selectedOptionIds}
              variation={pricedVariation}
            />
          </fieldset>
        );
      })}
    </div>
  );
}

(Variations as { supportsPlacement?: boolean }).supportsPlacement = true;

export default Variations;
