import { exportDraftPngs } from '../utils/draftExport';
import { seedOrSyncCanvas } from '../utils/draftTemplates';
import { renderKnockoutCanvasLegacy193 } from '../utils/imageKnockoutLegacy193';
import { renderKnockoutCanvas } from '../utils/imageKnockout';
import { bodyColourFromDesign, drawPrintTexture, printAreaFrame } from '../utils/printTexture';
import { FieldType } from '../utils/types';

export const REVIEW_FIELD_IDS = {
  outside: 419061,
  inside: 419181,
  text: 419066,
  logo: 419065,
} as const;

export const OUTSIDE_RED = '#cc0000';
export const INSIDE_BLUE = '#0066dd';

export type ReviewVariant = '193-flat' | '193-depth' | '194-depth';

export function reviewTemplate(depthEnabled: boolean) {
  const depth = depthEnabled ? { engravedDepth: true } : { engravedDepth: false };
  return {
    width: 1800,
    height: 320,
    editedByVariationFields: [
      { id: REVIEW_FIELD_IDS.outside },
      { id: REVIEW_FIELD_IDS.inside },
      { id: REVIEW_FIELD_IDS.text },
      { id: REVIEW_FIELD_IDS.logo },
    ],
    customisationMap: {
      regions: [
        { role: 'body_colour_fill', bbox: [0, 0, 1, 1] },
        { role: 'print_area', bbox: [0.06, 0.14, 0.88, 0.72] },
      ],
      fieldBindings: [
        { fieldId: REVIEW_FIELD_IDS.text, role: 'auto', regionRole: 'print_area' },
        {
          fieldId: REVIEW_FIELD_IDS.inside,
          role: 'text_fill',
          targetFieldId: REVIEW_FIELD_IDS.text,
          knockout: depth,
        },
        { fieldId: REVIEW_FIELD_IDS.outside, role: 'body_colour_fill' },
        { fieldId: REVIEW_FIELD_IDS.logo, role: 'auto', regionRole: 'print_area' },
        {
          fieldId: REVIEW_FIELD_IDS.inside,
          role: 'image_fill',
          targetFieldId: REVIEW_FIELD_IDS.logo,
          knockout: { whiteThreshold: 248, ...depth },
        },
      ],
      knockoutDefaults: { engravedDepth: false, whiteThreshold: 248 },
    },
  };
}

export function reviewVariations(logoDataUrl: string) {
  return [
    {
      value: '1',
      selectableOptions: [{ optionId: 1, colour: OUTSIDE_RED, value: 'Red' }],
      variationField: {
        id: REVIEW_FIELD_IDS.outside,
        fieldType: FieldType.COLOUR_SELECT,
        name: 'Outside color',
      },
    },
    {
      value: '2',
      selectableOptions: [{ optionId: 2, colour: INSIDE_BLUE, value: 'Blue' }],
      variationField: {
        id: REVIEW_FIELD_IDS.inside,
        fieldType: FieldType.COLOUR_SELECT,
        name: 'Inside color',
      },
    },
    {
      value: 'This is a message',
      variationField: {
        id: REVIEW_FIELD_IDS.text,
        fieldType: FieldType.TEXT_INPUT,
        name: 'Message',
      },
    },
    {
      variationFiles: [{ viewUrl: logoDataUrl, cachedViewUrl: logoDataUrl }],
      variationField: {
        id: REVIEW_FIELD_IDS.logo,
        fieldType: FieldType.FILE_UPLOAD,
        name: 'Logo',
      },
    },
  ];
}

export function seedReviewCanvas(logoDataUrl: string, depthEnabled: boolean) {
  const template = reviewTemplate(depthEnabled);
  return seedOrSyncCanvas(null, template, reviewVariations(logoDataUrl));
}

export function hooksForVariant(variant: ReviewVariant) {
  if (variant === '193-flat') {
    return {};
  }
  if (variant === '193-depth') {
    return {
      renderKnockoutCanvas: renderKnockoutCanvasLegacy193,
      legacy193TextEngrave: true,
    };
  }
  return {
    renderKnockoutCanvas,
    legacy193TextEngrave: false,
  };
}

export async function renderReviewDraftPng(
  logoDataUrl: string,
  variant: ReviewVariant,
): Promise<Buffer> {
  const depth = variant !== '193-flat';
  const state = seedReviewCanvas(logoDataUrl, depth);
  const { canvasPreview } = await exportDraftPngs(state, [], [], hooksForVariant(variant));
  const base64 = canvasPreview.replace(/^data:image\/png;base64,/, '');
  return Buffer.from(base64, 'base64');
}

export function renderReviewPrintTexture(
  logoDataUrl: string,
  variant: ReviewVariant,
  canvas: {
    getContext(contextId: '2d'): CanvasRenderingContext2D | null;
    width: number;
    height: number;
    toBuffer?: (mime: string) => Buffer;
  },
  images: Map<string, unknown>,
): void {
  const depth = variant !== '193-flat';
  const template = reviewTemplate(depth);
  const state = seedReviewCanvas(logoDataUrl, depth);
  const area = printAreaFrame(template, 0);
  const destHeight = canvas.height;
  const destWidth = canvas.width;
  const background = bodyColourFromDesign(state) || OUTSIDE_RED;
  drawPrintTexture(
    canvas.getContext('2d') as any,
    state,
    area,
    images,
    destWidth,
    destHeight,
    background,
    { template, hooks: hooksForVariant(variant) },
  );
}