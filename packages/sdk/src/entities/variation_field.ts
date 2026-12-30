import lodash from 'lodash';
import { DiscountGroup } from './discount_group.js';
import { Entity } from '../entity.js';
import { InventoryGroup } from './inventory_group.js';
import { Product } from './product.js';
import { Variation } from './variation.js';
import { VariationFieldSizeBracket } from './variation_field_size_bracket.js';
import { VariationFieldsOption } from './variation_fields_option.js';
import { FieldType } from '../constants/field_types.js';

const { cloneDeepWith } = lodash;

export class VariationField extends Entity {
  protected static resourceName = 'variation_fields';
  protected static singularName = 'variationField';
  protected static pluralName = 'variationFields';

  @VariationField.property({type: Date})
  public archived?: Date | null;

  @VariationField.property()
  public id?: number;

  @VariationField.property()
  public position?: number;

  /** Columns this field spans. Null is the full width of its list. */
  @VariationField.property({type: Number})
  public layoutSpan?: number | null;

  /** Image Select cards per row on wide screens. */
  @VariationField.property({type: Number})
  public optionColumns?: number | null;

  @VariationField.property()
  public required?: boolean;

  @VariationField.property()
  public independent?: boolean;

  /** Independent fields only. True sits below the group block, false above. */
  @VariationField.property({type: Boolean})
  public placeAfterGroups?: boolean | null;

  @VariationField.property()
  public name?: string;

  @VariationField.property()
  public instructions?: string;

  @VariationField.property({type: String})
  public placeholder?: string | null;

  @VariationField.property()
  public defaultValue?: string;

  @VariationField.property()
  public currency?: string;

  @VariationField.property()
  public fieldType?: FieldType;

  @VariationField.property()
  public margin?: number;

  @VariationField.property()
  public variationCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public variationCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public variationUnitCost?: number;

  @VariationField.property({embeddedByDefault: false})
  public buyUnitCost?: number;

  @VariationField.property({embeddedByDefault: false})
  public buyCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public variationUnitCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public rows?: number;

  @VariationField.property({type: Number})
  public fieldMin?: number | null;

  @VariationField.property({type: Number})
  public fieldMax?: number | null;

  @VariationField.property()
  public allowDecimal?: boolean;

  @VariationField.property()
  public allowAllPantones?: boolean;

  @VariationField.property({type: Boolean})
  public optionSearch?: boolean;

  @VariationField.property()
  public isHtml?: boolean;

  @VariationField.property()
  public considerBusinessHours?: boolean;

  @VariationField.property()
  public shippingTimeIncluded?: boolean;

  @VariationField.property()
  public sellerProductEditable?: boolean;

  @VariationField.property()
  public multipleSelect?: boolean;

  @VariationField.property()
  public rebaseShipmentMeasurements?: boolean;

  @VariationField.property()
  public showFilePreview?: boolean;

  @VariationField.property()
  public allowFileMultiple?: boolean;

  @VariationField.property()
  public allowFileJpeg?: boolean;

  @VariationField.property()
  public allowFileGif?: boolean;

  @VariationField.property()
  public allowFilePdf?: boolean;

  @VariationField.property()
  public allowFilePng?: boolean;

  @VariationField.property()
  public allowFileAi?: boolean;

  /**
   * File upload and embroidery fields. When true, the design editor can
   * repeat the uploaded artwork as a pattern across the template.
   */
  @VariationField.property()
  public allowPatternRepeat?: boolean;

  @VariationField.property({type: Number})
  public colourRepeatMin?: number | null;

  @VariationField.property({type: Number})
  public colourRepeatMax?: number | null;

  @VariationField.property()
  public maxColours?: number;

  @VariationField.property()
  public simplifyColours?: boolean;

  @VariationField.property()
  public colourVariationCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public colourVariationCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public colourVariationUnitCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public colourVariationUnitCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public heightVariationCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public heightVariationCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public heightVariationUnitCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public heightVariationUnitCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public widthVariationCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public widthVariationCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public widthVariationUnitCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public widthVariationUnitCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property({type: Number})
  public heightFieldMin?: number | null;

  @VariationField.property({type: Number})
  public heightFieldMax?: number | null;

  @VariationField.property({type: Number})
  public widthFieldMin?: number | null;

  @VariationField.property({type: Number})
  public widthFieldMax?: number | null;

  @VariationField.property()
  public areaUnit?: string;

  @VariationField.property()
  public areaInputType?: string;

  @VariationField.property({type: Number})
  public areaStep?: number | null;

  @VariationField.property()
  public aspectRatioLock?: boolean;

  @VariationField.property({type: Number})
  public aspectRatio?: number | null;

  /** File upload. When true, one image can become a cutout or silhouette. */
  @VariationField.property()
  public shapeFromArtwork?: boolean;

  /** White rim width in millimetres for a cutout. Default 2.5. */
  @VariationField.property({type: Number})
  public shapeBorderMm?: number | null;

  /** When true, the designer extrudes the cut into a 3D solid. */
  @VariationField.property()
  public shapePreview3d?: boolean;

  /**
   * File upload. When true, the customer enters Width x Height and the
   * longest side is priced from `sizeBrackets`.
   */
  @VariationField.property()
  public measureArtwork?: boolean;

  /**
   * File upload measurement. True measures the cut outline including the
   * rim. False measures the artwork itself. Default true.
   */
  @VariationField.property({type: Boolean})
  public sizeIncludesBorder?: boolean | null;

  /** Longest-side price bands for a measured File Upload. */
  @VariationField.property({arrayType: 'VariationFieldSizeBracket'})
  public sizeBrackets?: VariationFieldSizeBracket[];

  @VariationField.property()
  public embroideryInputMode?: string;

  /**
   * Embroidery only. False hides the width and height inputs and the
   * measured size under the artwork. Absent, null, or true keeps them
   * visible. Width, height, and coverage are still stored for pricing.
   */
  @VariationField.property({type: Boolean})
  public showEmbroiderySize?: boolean | null;

  @VariationField.property({type: Number})
  public stitchDensity?: number;

  @VariationField.property({type: Number})
  public averageStitchLengthMm?: number;

  @VariationField.property()
  public stitchVariationCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public stitchVariationCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public stitchVariationUnitCost?: number;

  @VariationField.property({type: 'DiscountGroup'})
  public stitchVariationUnitCostDiscountGroup?: DiscountGroup | null;

  @VariationField.property()
  public product?: Product;

  @VariationField.property({arrayType: 'VariationFieldsOption'})
  public selectedBy?: VariationFieldsOption[];

  /** Options that unlock colourRepeatMax. Empty means the limit always applies. */
  @VariationField.property({arrayType: 'VariationFieldsOption'})
  public colourRepeatSelectedBy?: VariationFieldsOption[];

  @VariationField.property({type: 'InventoryGroup'})
  public inventoryGroup?: InventoryGroup;

  @VariationField.property({type: 'InventoryGroup'})
  public linkedInventoryGroup?: InventoryGroup;

  @VariationField.property({arrayType: 'Variation'})
  public variations?: Variation[];

  @VariationField.property({arrayType: 'VariationFieldsOption'})
  public options?: VariationFieldsOption[];

  public isSelectable = () => {
    if (this.fieldType === undefined) {
      throw new Error('fieldType is undefined, did you forget to embed it?');
    }
    if (this.fieldType === FieldType.PANTONE_COLOUR_SELECT) {
      return !this.allowAllPantones;
    }
    const selectable = new Set([FieldType.SELECT,
      FieldType.CHECKBOX,
      FieldType.RADIO,
      FieldType.IMAGE_SELECT,
      FieldType.COLOUR_SELECT,
      FieldType.COLOUR_EXTRACT]);
    return selectable.has(this.fieldType);
  };

  public buildEmptyVariation = () => {
    if (this.defaultValue === undefined) {
      throw new Error('defaultValue is undefined, did you forget to embed it?');
    }
    if (this.variationCost === undefined) {
      const err = 'variationCost is undefined, did you forget to embed it?';
      throw new Error(err);
    }
    if (this.options === undefined) {
      throw new Error('options is undefined, did you forget to embed it?');
    }
    const result = new this.merchi.Variation(this.merchi);
    result.selectableOptions = [];
    if (this.fieldType === FieldType.COLOUR_EXTRACT) {
      result.value = this.defaultValue;
      result.onceOffCost = 0;
      result.variationFiles = [];
    } else if (
      this.fieldType === FieldType.PANTONE_COLOUR_SELECT &&
      this.allowAllPantones
    ) {
      result.value = this.defaultValue;
      result.onceOffCost = this.variationCost;
    } else if (this.fieldType === FieldType.AREA) {
      result.value = this.defaultValue;
      result.onceOffCost = 0;
    } else if (this.fieldType === FieldType.EMBROIDERY) {
      result.value = '';
      result.onceOffCost = 0;
      result.variationFiles = [];
    } else if (this.isSelectable()) {
      let onceOffCost = 0;
      const value = [];
      for (const option of this.options) {
        if ((this.sellerProductEditable && option.include) ||
          (!this.sellerProductEditable && option.default)) {
          if (option.variationCost === undefined) {
            throw new Error('option.variationCost is undefined, did you ' +
                            'forget to embed it?');
          }
          value.push(option.id);
          onceOffCost += option.variationCost;
        }
        result.selectableOptions.push(option.buildVariationOption());
      }
      result.value = value.join();
      result.onceOffCost = onceOffCost;
    } else {
      result.value = this.defaultValue;
      result.onceOffCost = this.variationCost;
    }
    result.unitCostTotal = 0;
    result.cost = result.onceOffCost;
    function customiser(value: any, index: any) {
      if (index === 'merchi') {
        return value;
      }
    }
    result.variationField = cloneDeepWith(this, customiser);
    return result;
  };
}
