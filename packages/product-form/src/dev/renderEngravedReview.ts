import { exportDraftPngs } from '../utils/draftExport';
import { seedOrSyncCanvas } from '../utils/draftTemplates';
import type { DraftCanvasState } from '../utils/types';
import { renderKnockoutCanvas } from '../utils/imageKnockout';
import { bodyColourFromDesign, drawPrintTexture, type PrintFrame } from '../utils/printTexture';
import { FieldType, type KnockoutColourMode } from '../utils/types';

export const REVIEW_FIELD_IDS = {
  outside: 419061,
  inside: 419181,
  text: 419066,
  logo: 419065,
} as const;

export const OUTSIDE_RED = '#cc0000';
export const OUTSIDE_WHITE = '#ffffff';
export const OUTSIDE_BLUE = '#0066dd';
export const INSIDE_BLUE = '#0066dd';

export type ReviewBand = 'red' | 'white' | 'blue';
export type ReviewRelief = 'flat' | 'deboss' | 'emboss';

export function reviewTemplate(
  relief: ReviewRelief = 'deboss',
  colourMode?: KnockoutColourMode,
) {
  const knockout = relief === 'flat'
    ? { engravedDepth: false as const }
    : relief === 'emboss'
      ? { engravedDepth: true as const, relief: 'emboss' as const, colourMode }
      : { engravedDepth: true as const, colourMode };
  return {
    width: 1800,
    height: 320,
    editedByVariationFields: [
      { id: REVIEW_FIELD_IDS.outside },
      { id: REVIEW_FIELD_IDS.inside },
      { id: REVIEW_FIELD_IDS.logo },
      { id: REVIEW_FIELD_IDS.text },
    ],
    customisationMap: {
      regions: [
        { role: 'body_colour_fill', bbox: [0, 0, 1, 1] },
        { role: 'print_area', bbox: [0.06, 0.16, 0.26, 0.68] },
        { role: 'print_area', bbox: [0.34, 0.16, 0.6, 0.68] },
      ],
      fieldBindings: [
        { fieldId: REVIEW_FIELD_IDS.text, role: 'auto', regionRole: 'print_area' },
        {
          fieldId: REVIEW_FIELD_IDS.inside,
          role: 'text_fill',
          targetFieldId: REVIEW_FIELD_IDS.text,
          knockout,
        },
        { fieldId: REVIEW_FIELD_IDS.outside, role: 'body_colour_fill' },
        { fieldId: REVIEW_FIELD_IDS.logo, role: 'auto', regionRole: 'print_area' },
        {
          fieldId: REVIEW_FIELD_IDS.inside,
          role: 'image_fill',
          targetFieldId: REVIEW_FIELD_IDS.logo,
          knockout: { whiteThreshold: 248, ...knockout },
        },
      ],
      knockoutDefaults: {
        engravedDepth: false,
        whiteThreshold: 248,
        colourMode,
      },
    },
  };
}

export function reviewVariations(band: ReviewBand, logoDataUrl: string) {
  const outside = band === 'white'
    ? OUTSIDE_WHITE
    : band === 'blue'
      ? OUTSIDE_BLUE
      : OUTSIDE_RED;
  const inside = band === 'white' ? OUTSIDE_WHITE : band === 'blue' ? OUTSIDE_BLUE : INSIDE_BLUE;
  return [
    {
      value: '1',
      selectableOptions: [{ optionId: 1, colour: outside, value: band === 'white' ? 'White' : 'Red' }],
      variationField: {
        id: REVIEW_FIELD_IDS.outside,
        fieldType: FieldType.COLOUR_SELECT,
        name: 'Outside color',
      },
    },
    {
      value: '2',
      selectableOptions: [{ optionId: 2, colour: inside, value: band === 'white' ? 'White' : 'Blue' }],
      variationField: {
        id: REVIEW_FIELD_IDS.inside,
        fieldType: FieldType.COLOUR_SELECT,
        name: 'Inside color',
      },
    },
    {
      value: 'UNITY',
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

/** Full-band frame for review textures (both print areas, not region 0 only). */
export function reviewPrintFrame(template: { width?: number; height?: number }): PrintFrame {
  return {
    x: 0,
    y: 0,
    width: Number(template?.width) || 1800,
    height: Number(template?.height) || 320,
  };
}

export function layoutReviewCanvas(state: DraftCanvasState, band?: ReviewBand): DraftCanvasState {
  const objects = (state.objects || []).map((obj) => {
    if (Number(obj.merchiFieldId) === REVIEW_FIELD_IDS.logo) {
      return {
        ...obj,
        x: 96,
        y: 44,
        width: 260,
        height: 232,
        lockAspectRatio: true,
      };
    }
    if (Number(obj.merchiFieldId) === REVIEW_FIELD_IDS.text) {
      return {
        ...obj,
        x: 420,
        y: 88,
        width: 1280,
        height: 144,
        align: 'left',
        fontSize: 76,
        text: band === 'blue' ? 'JAMES WAS HERE' : 'UNITY',
      };
    }
    return obj;
  });
  return { ...state, objects };
}

export function seedReviewCanvas(
  band: ReviewBand,
  logoDataUrl: string,
  relief: ReviewRelief = 'deboss',
  colourMode?: KnockoutColourMode,
) {
  const template = reviewTemplate(relief, colourMode);
  const state = seedOrSyncCanvas(null, template, reviewVariations(band, logoDataUrl));
  return layoutReviewCanvas(state, band);
}

export async function renderReviewDraftPng(
  band: ReviewBand,
  logoDataUrl: string,
  relief: ReviewRelief = 'deboss',
  colourMode?: KnockoutColourMode,
): Promise<Buffer> {
  const state = seedReviewCanvas(band, logoDataUrl, relief, colourMode);
  const { canvasPreview } = await exportDraftPngs(state, [], [], { renderKnockoutCanvas });
  const base64 = canvasPreview.replace(/^data:image\/png;base64,/, '');
  return Buffer.from(base64, 'base64');
}

export function renderReviewPrintTexture(
  band: ReviewBand,
  logoDataUrl: string,
  canvas: {
    getContext(contextId: '2d'): CanvasRenderingContext2D | null;
    width: number;
    height: number;
    toBuffer?: (mime: string) => Buffer;
  },
  images: Map<string, unknown>,
  relief: ReviewRelief = 'deboss',
  colourMode?: KnockoutColourMode,
): void {
  const template = reviewTemplate(relief, colourMode);
  const state = seedReviewCanvas(band, logoDataUrl, relief, colourMode);
  const area = reviewPrintFrame(template);
  const destHeight = canvas.height;
  const destWidth = canvas.width;
  const background = bodyColourFromDesign(state) || (band === 'white' ? OUTSIDE_WHITE : OUTSIDE_RED);
  drawPrintTexture(
    canvas.getContext('2d') as any,
    state,
    area,
    images,
    destWidth,
    destHeight,
    background,
    { template, hooks: { renderKnockoutCanvas } },
  );
}