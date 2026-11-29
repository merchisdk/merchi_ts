'use client';
import * as React from 'react';
import { MerchiProductFormProvider } from '../context/MerchiProductFormProvider';
import InputProductQuantity from './InputProductQuantity';
import ProductTotalCost from './ProductTotalCost';
import ProductButtonsSubmit from './ProductButtonsSubmit';
import { ProductDraftsCta } from './drafts/ProductDraftsHost';
import ProductTitle from './ProductTitle';
import Variations from './Variations';
import VariationsGroups from './VariationsGroups';
import { isProductLeadForm } from './utils';
import { independentPlacementSides } from '../utils/variationPlacement';
import FormLead, { type LeadContactFallback } from './FormLead';
import ProductFeatureDeadline from './ProductFeatureDeadline';
import ProductGroupBuyStatus from './ProductGroupBuyStatus';
import '../styles/globals.css';

interface Props {
  allowAddToCart?: boolean;
  apiUrl?: string;
  hcaptchaSiteKey?: string;
  contactFallback?: LeadContactFallback;
  classNameAlertSellerEditable?: string;
  classNameButtonSubmit?: string;
  classNameButtonGroupAdd?: string;
  classNameButtonGroupRemove?: string;
  classNameButtonsSubmitContainer?: string;
  classNameFileUploadContainer?: string;
  classNameFileUpload?: string;
  classNameFilePreviewContainer?: string;
  classNameFileUploadTextContainer?: string;
  classNameFilePreviewIconWrapper?: string;
  classNameFileUploadButton?: string;
  classNameFileUploadIcon?: string;
  classNameFileUploadIconSecond?: string;
  classNameFileUploadIconContainer?: string;
  classNameFileListItem?: string;
  classNameFileButtonDownload?: string;
  classNameFileButtonDelete?: string;
  classNameFileListItemContainer?: string;
  classNameGroupsContainer?: string;
  classNameGroupPriceContainer?: string;
  classNameInput?: string;
  classNameInputContainer?: string;
  classNameInventoryStatus?: string;
  classNameOptionContainer?: string;
  classNameOptionInput?: string;
  classNameOptionLabel?: string;
  classNameOptionSuper?: string;
  classNameOptionsCheckboxRadioContainer?: string;
  classNameOptionImage?: string;
  classNameOptionImageContainer?: string;
  classNameOptionColour?: string;
  classNameOptionColourContainer?: string;
  classNameProductTitle?: string;
  classNameProductOriginTitle?: string;
  classNameProductTotalContainer?: string;
  classNameProductTotal?: string;
  classNameQuantityLabelContainer?: string;
  classNameUnitPrice?: string;
  classNamePriceMatrix?: string;
  hideCalculatedPrice?: boolean;
  hideQuantityField?: boolean;
  hideSubmitButtons?: boolean;
  hideCost?: boolean;
  hideCountry?: boolean;
  hideTitle?: boolean;
  initJob?: any;
  initProduct: any;
  onBuyNow?: (job: any) => void;
  onGetQuote?: (job: any) => void;
  onSubmit?: (job: any) => void;
  showFeatureDeadline?: boolean;
  showGroupBuyStatus?: boolean;
  showPriceMatrix?: boolean;
}

function MerchiProductForm(props: Props) {
  const {
    hideQuantityField = false,
    hideSubmitButtons = false,
    hideTitle = false,
    initProduct,
    showFeatureDeadline,
    showGroupBuyStatus,
  } = props;
  const { groupsFirst, groupVariationFields, independentVariationFields } = initProduct;
  const hasGroups = Array.isArray(groupVariationFields) && groupVariationFields.length > 0;
  const sides = independentPlacementSides(independentVariationFields, groupsFirst);
  const isLeadForm = isProductLeadForm(initProduct);

  if (isLeadForm) {
    return (
      <MerchiProductFormProvider {...props}>
        <FormLead hideSubmitButtons={hideSubmitButtons} contactFallback={props.contactFallback} />
      </MerchiProductFormProvider>
    );
  }

  return (
    <MerchiProductFormProvider {...props}>
      {!hideTitle && <ProductTitle />}
      {showFeatureDeadline && <ProductFeatureDeadline />}
      {showGroupBuyStatus && <ProductGroupBuyStatus />}
      {!hideQuantityField && <InputProductQuantity />}
      <div className='merchi-embed-form_variantion-container'>
        {hasGroups && Array.isArray(independentVariationFields) ? (
          <>
            {sides.hasBefore && <Variations placeAfterGroups={false} />}
            <VariationsGroups />
            {sides.hasAfter && <Variations placeAfterGroups={true} />}
          </>
        ) : (
          <>
            {groupsFirst && <VariationsGroups />}
            <Variations />
            {!groupsFirst && <VariationsGroups />}
          </>
        )}
      </div>
      <ProductTotalCost />
      <ProductDraftsCta />
      {!hideSubmitButtons && <ProductButtonsSubmit />}
    </MerchiProductFormProvider>
  );
}

export default MerchiProductForm;
