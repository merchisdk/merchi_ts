/** A selectable option within a variation field (e.g. a colour swatch). */
export interface OptionJson {
  id?: number;
  value?: string;
  colour?: string;
  isExtracted?: boolean;
  isVisible?: boolean;
  available?: boolean;
  linkedFile?: { id?: string; viewUrl?: string };
}

/** A single variation field definition on a product. */
export interface VariationFieldJson {
  id?: number;
  name?: string;
  fieldType?: number;
  required?: boolean;
  currency?: string;
  options?: OptionJson[];
  colourRepeatMin?: number | null;
  colourRepeatMax?: number | null;
  colourRepeatSelectedBy?: Array<{ id?: number }>;
  maxColours?: number;
  simplifyColours?: boolean;
  colourVariationCost?: number;
  colourVariationUnitCost?: number;
  embroideryInputMode?: string;
  /**
   * False hides the height and width inputs. Absent, null, or true keeps
   * them visible. Pricing still uses the saved width, height, and coverage.
   */
  showEmbroiderySize?: boolean | null;
  /** File upload and embroidery. Lets the design editor repeat the upload as a pattern. */
  allowPatternRepeat?: boolean;
  /** File upload. When true, customers enter Width x Height and size brackets price the longest side. */
  measureArtwork?: boolean;
  sizeIncludesBorder?: boolean | null;
  shapeFromArtwork?: boolean;
  shapeBorderMm?: number | null;
  widthFieldMin?: number | null;
  widthFieldMax?: number | null;
  heightFieldMin?: number | null;
  heightFieldMax?: number | null;
  areaUnit?: string;
  areaStep?: number | null;
  areaInputType?: string;
  aspectRatioLock?: boolean;
  sizeBrackets?: Array<{
    id?: number;
    originalId?: number | null;
    position?: number;
    label?: string | null;
    minMm?: number;
    maxMm?: number;
    variationCost?: number;
    variationUnitCost?: number;
    variationCostDiscountGroup?: { id?: number } | null;
    variationUnitCostDiscountGroup?: { id?: number } | null;
  }>;
  stitchDensity?: number;
  stitchVariationCost?: number;
  stitchVariationUnitCost?: number;
}

/** A variation selection within a job (one chosen field value). */
export interface VariationJson {
  id?: number;
  variationField?: number | VariationFieldJson;
  value?: string | number | null;
  selectedOptions?: OptionJson[];
  variationFiles?: Array<{ id?: string }>;
  isVisible?: boolean;
}

/** A grouped line item: a set of variations with its own quantity. */
export interface VariationsGroupJson {
  id?: number;
  quantity?: number;
  groupCost?: number | null;
  variations?: VariationJson[];
  inventoryCount?: number;
  inventorySufficient?: boolean;
}
