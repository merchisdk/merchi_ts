import * as React from 'react';
import { useWatch } from 'react-hook-form';
import { variationCostDetail } from './utils';
import { estimateAreaCosts } from '../utils/area';
import { estimateEmbroideryCosts } from '../utils/embroidery';
import {
  displayQuantity,
  groupIndexFromVariationName,
} from '../utils/quantityAdjustedCosts';
import { productHasGroups } from '../utils/products';
import { costsFromSelectedOptions } from '../utils/selectedVariationCosts';
import { FieldType } from '../utils/types';
import { useMerchiFormContext } from '../context/MerchiProductFormProvider';
import { CgSpinner } from 'react-icons/cg';
import VariationFieldInputInstructions from './VariationFieldInputInstructions';

interface Props {
  forceHideCost?: boolean;
  name?: string;
  variation: any;
  variationClassName?: string;
  /** Live field value shown beside the name (e.g. Area dimensions). */
  valueSummary?: string | null;
  optionCountLabel?: string | null;
}

function VariationLabel({
  forceHideCost,
  name,
  variation = {},
  variationClassName,
  valueSummary,
  optionCountLabel,
}: Props) {
  const { cost, variationField = {} } = variation;
  const { instructions, sellerProductEditable } = variationField;
  const { control, hideCost, loading, product } = useMerchiFormContext();
  const fieldType = Number(variationField?.fieldType);
  const isEmbroidery = fieldType === FieldType.EMBROIDERY;
  const fileMode = isEmbroidery && variationField?.embroideryInputMode !== 'text';
  const groupIndex = isEmbroidery ? groupIndexFromVariationName(name || '') : null;
  const hasGroups = isEmbroidery && productHasGroups(product);
  const watchedValue = useWatch({
    control,
    name: name ? `${name}.value` : 'value',
    disabled: !name,
  });
  const watchedSelectedOptions = useWatch({
    control,
    name: name ? `${name}.selectedOptions` : 'selectedOptions',
    disabled: !name,
  });
  const watchedFiles = useWatch({
    control,
    name: name ? `${name}.variationFiles` : 'variationFiles',
    disabled: !name || !fileMode,
  });
  const watchedQuantity = useWatch({
    control,
    name:
      groupIndex != null
        ? `variationsGroups.${groupIndex}.quantity`
        : 'quantity',
    disabled: !isEmbroidery || (groupIndex == null && hasGroups),
  });
  const watchedGroups = useWatch({
    control,
    name: 'variationsGroups',
    disabled: !isEmbroidery || groupIndex != null || !hasGroups,
  });
  const variationForCosts = {
    ...variation,
    selectedOptions: watchedSelectedOptions ?? variation.selectedOptions,
  };
  const liveValue = name ? watchedValue : variation.value;
  const liveFiles = fileMode
    ? (name ? (watchedFiles ?? variation.variationFiles) : variation.variationFiles)
    : variation.variationFiles;
  const quantity = isEmbroidery
    ? displayQuantity({
        groupIndex,
        groupQuantity: watchedQuantity,
        groups: watchedGroups,
        jobQuantity: watchedQuantity,
        hasGroups,
      })
    : undefined;
  const areaCosts =
    fieldType === FieldType.AREA
      ? estimateAreaCosts(variationField, liveValue)
      : null;
  const embroideryCosts = isEmbroidery
    ? estimateEmbroideryCosts(variationField, liveValue, {
        variationFiles: liveFiles,
        quantity,
      })
    : null;
  const currency = variationField?.currency || variation.currency;
  const costSource = areaCosts
    ? {
        ...variationForCosts,
        onceOffCost: areaCosts.onceOffCost,
        unitCost: areaCosts.unitCost,
        currency,
      }
    : embroideryCosts
      ? {
          ...variationForCosts,
          onceOffCost: embroideryCosts.onceOffCost,
          unitCost: embroideryCosts.unitCost,
          currency,
        }
      : {
          ...variationForCosts,
          ...costsFromSelectedOptions(variationForCosts, liveValue),
        };
  const { onceOffCost, unitCost } = costSource;
  const hasExtraCost = Number(onceOffCost) > 0 || Number(unitCost) > 0;
  return (
    <>
      <div
        className={`d-flex align-items-center mb-1 ${variationClassName || ''}`}
      >
        <div
          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}
          className={`align-items-center flex-wrap gap-1${variationClassName ? variationClassName + '-title' : ''
            }`}
        >
          {`${variationField?.name ?? ''} `}
          {valueSummary ? (
            <span className='merchi-embed-form_variation-value-summary text-muted'>
              {valueSummary}
            </span>
          ) : null}
          {loading && cost ? (
            <CgSpinner fontSize='1.25rem' className='animate_spin ml-1' />
          ) : hideCost || forceHideCost ? (
            ''
          ) : hasExtraCost && !sellerProductEditable ? (
            <span className='merchi-embed-form_variation-cost-detail'>
              {variationCostDetail(costSource)}
            </span>
          ) : (
            ''
          )}
        </div>
        {optionCountLabel ? (
          <span className='merchi-embed-form_option-count'>{optionCountLabel}</span>
        ) : null}
      </div>
      {instructions && (
        <VariationFieldInputInstructions instructions={instructions} />
      )}
    </>
  );
}

export default VariationLabel;
