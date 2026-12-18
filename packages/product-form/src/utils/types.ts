export enum ProductType {
  SUPPLIER_MOD = 0,
  SUPPLIER = 1,
  SELLER = 2,
  SELLER_MOD = 3,
  CLONED_SUPPLIER_MOD = 4,
  CLONED_SELLER_MOD = 5,
  PRODUCTION_MOD = 6,
  CLONED_SUPPLIER = 7,
  INVENTORY_SELLER = 8,
  INVENTORY_SUPPLIER = 9,
  SELLER_GROUP_BUY = 10,
  SUPPLIER_RESELL_MOD = 11,
  SUPPLIER_RESELL = 12,
  SUPPLIER_GROUP_BUY_INVENTORY = 13,
  CLONED_INVENTORY_SELLER = 14,
  CLONED_SELLER_GROUP_BUY_INVENTORY = 15,
  CLONED_SUPPLIER_RESELL_MOD = 16,
  SUPPLIER_TO_SUPPLIER_RESELL_MOD = 17,
  CLONED_SUPPLIER_RESELL = 18,
  SUPPLY_DOMAIN_REFERENCE = 19,
  SELLER_FILE_DOWNLOAD = 20,
  SUPPLIER_MOD_SUPPLY_CHAIN_REQUEST = 21,
  SUPPLIER_SUPPLY_CHAIN_REQUEST = 22,
  LEAD_FORM = 23,
}

export enum FieldType {
  TEXT_INPUT = 1,
  SELECT = 2,
  FILE_UPLOAD = 3,
  TEXT_AREA = 4,
  NUMBER_INPUT = 5,
  CHECKBOX = 6,
  RADIO = 7,
  FIELD_INSTRUCTIONS = 8,
  IMAGE_SELECT = 9,
  COLOUR_PICKER = 10,
  COLOUR_SELECT = 11,
  TURNAROUND_TIME = 12,
  COLOUR_EXTRACT = 13,
  AREA = 14,
  PANTONE_COLOUR_SELECT = 15,
  EMBROIDERY = 16,
}

export type DraftCanvasObjectType = 'text' | 'image' | 'rect';

export type DraftArtworkRole =
  | 'auto'
  | 'text'
  | 'image'
  | 'text_fill'
  | 'image_fill'
  | 'body_colour_fill';

export type DraftKnockoutRelief = 'deboss' | 'emboss';

export type KnockoutReliefMode = 'flat' | DraftKnockoutRelief;

export type KnockoutColourMode = 'auto' | 'flat';

export interface DraftKnockoutOptions {
  /** JPG or solid backgrounds: channels at or above this value are treated as transparent (0-255). */
  whiteThreshold?: number;
  /** Subtle inner shading on knockout edges for engraved text and logos. Default false. */
  engravedDepth?: boolean;
  /** Recessed (deboss) or raised (emboss) relief. When set, depth shading is enabled. */
  relief?: DraftKnockoutRelief;
  /**
   * Multi-colour logo relief strategy when engravedDepth/relief is on.
   * `auto` separates ground vs mark colours; `flat` preserves union knockout.
   */
  colourMode?: KnockoutColourMode;
  /** Visible band colour under the artwork when engravedDepth is on. */
  bandColour?: string;
  insideColourHint?: string;
  insideBlend?: number;
  darkenFactor?: number;
  lightenFactor?: number;
  /**
   * When true, engraved logos keep their source pixels instead of a single fill tint
   * while whiteThreshold and relief shading still apply.
   */
  keepImageColours?: boolean;
  /**
   * 3D bump strength. Default 8 when relief is on, strong enough to read on a wristband.
   * Ignored for flat (non-engraved) products.
   */
  bumpScale?: number;
  /** Soft-ramp blur radius in bump-texture pixels. Default about 3.5. */
  bumpBlur?: number;
  /** Peak bump deviation from the flat value 128. Default 84. Range 0-127. */
  reliefDepth?: number;
  /** Bevel rim width in pixels at a 600px reference size. Default 12. Scaled with the artwork. */
  rimWidth?: number;
  /** Inner-wall shadow strength. Default about 0.7. */
  rimShadow?: number;
  /** Lit inner wall and outer lip strength. Default about 0.92. */
  rimHighlight?: number;
  /** Multiplier on the baked bevel. 0 disables the baked pass. Default 1. */
  bevelStrength?: number;
  /**
   * Longest edge of the 3D print texture when this product uses relief.
   * Default 2048. Values above 4096 are clamped. Flat products stay at 1024.
   */
  textureMaxEdge?: number;
  /** Band fill pixels under the artwork when fill tracks body colour (segmented / swirl). */
  bandColourSource?: CanvasImageSource;
}

export interface DraftEditorPermissions {
  allowRotation?: boolean;
  allowScale?: boolean;
  allowTextColour?: boolean;
  allowTextAlign?: boolean;
  allowTextSize?: boolean;
  allowedColours?: string[];
  /**
   * File upload and embroidery fields. When true, the customer can repeat
   * the uploaded artwork as a pattern. Off unless explicitly set.
   */
  allowPatternRepeat?: boolean;
}

export interface DraftFieldBinding {
  fieldId: number;
  role?: DraftArtworkRole;
  targetFieldId?: number;
  lockAspectRatio?: boolean;
  editor?: DraftEditorPermissions;
  regionRole?: 'print_area' | 'text_placeholder';
  knockout?: DraftKnockoutOptions;
}

export interface DraftCanvasObject {
  id: string;
  type: DraftCanvasObjectType;
  merchiFieldId?: number;
  colourFieldId?: number;
  artworkRole?: DraftArtworkRole;
  regionRole?: 'print_area' | 'text_placeholder';
  regionIndex?: number;
  locked?: boolean;
  lockAspectRatio?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  text?: string;
  fontSize?: number;
  fill?: string;
  fillStyle?: 'solid' | 'swirl';
  fills?: string[];
  multiplyFill?: boolean;
  fontFamily?: string;
  align?: string;
  src?: string;
  /** Cutout or silhouette generated from an upload. The artboard stays clear so the white rim shows. */
  shapedArtwork?: boolean;
  name?: string;
  /** When true, this image is tiled across its print region or the template. */
  patternRepeat?: boolean;
  /** Space between pattern tiles, in template pixels. Ignored unless patternRepeat is set. */
  patternGap?: number;
  /** When artworkRole is image_fill, fill is the engraved colour (usually from a linked colour field). */
  engravedDepth?: boolean;
  knockoutRelief?: DraftKnockoutRelief;
  knockoutWhiteThreshold?: number;
  knockoutColourMode?: KnockoutColourMode;
}

export interface DraftCanvasState {
  width: number;
  height: number;
  objects: DraftCanvasObject[];
  detachedFieldIds?: number[];
  /** Customer choice when the template allows more than one base-colour style. */
  bodyColourMode?: 'segmentation' | 'mix';
}

export interface RenderedDraftPreview {
  templateId: number;
  draft: string; // base64 string of the template artwork as a draft
  canvasPreview: string; // base64 string of the template rendered with the full canvas
  canvasJson?: DraftCanvasState;
}

export interface DraftTemplateData {
  groupIndex: number;
  productId: number;
  templateData: RenderedDraftPreview[];
  previews: any[];
}

export const BLANK_TEMPLATE_ID = 0;
export const DEFAULT_ARTBOARD = { width: 1000, height: 1000 };

export interface MerchiFile {
  id?: number;
  uploadId?: string;
  name?: string | null;
  mimetype?: string | null;
  size?: number;
  creationDate?: Date | null;
  archived?: Date | null;
  cachedViewUrl?: string | null;
  viewUrlExpires?: Date | null;
  cachedDownloadUrl?: string | null;
  fileData?: File;
}
