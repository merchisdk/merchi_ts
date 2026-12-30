import { DiscountGroup } from './discount_group.js';
import { Entity } from '../entity.js';
import { VariationField } from './variation_field.js';

export class VariationFieldSizeBracket extends Entity {
  protected static resourceName = 'variation_field_size_brackets';
  protected static singularName = 'variationFieldSizeBracket';
  protected static pluralName = 'variationFieldSizeBrackets';

  @VariationFieldSizeBracket.property({type: Date})
  public archived?: Date | null;

  @VariationFieldSizeBracket.property()
  public id?: number;

  @VariationFieldSizeBracket.property({type: Number})
  public originalId?: number | null;

  @VariationFieldSizeBracket.property()
  public position?: number;

  @VariationFieldSizeBracket.property({type: String})
  public label?: string | null;

  @VariationFieldSizeBracket.property({type: Number})
  public minMm?: number | null;

  @VariationFieldSizeBracket.property({type: Number})
  public maxMm?: number | null;

  @VariationFieldSizeBracket.property()
  public variationCost?: number;

  @VariationFieldSizeBracket.property({type: 'DiscountGroup'})
  public variationCostDiscountGroup?: DiscountGroup | null;

  @VariationFieldSizeBracket.property()
  public variationUnitCost?: number;

  @VariationFieldSizeBracket.property({type: 'DiscountGroup'})
  public variationUnitCostDiscountGroup?: DiscountGroup | null;

  @VariationFieldSizeBracket.property({type: VariationField})
  public variationField?: VariationField | null;
}
