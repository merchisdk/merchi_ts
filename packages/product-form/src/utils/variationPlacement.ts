export function fieldPlacesAfterGroups(
  field: { placeAfterGroups?: boolean | null } | null | undefined,
  groupsFirst?: boolean | null,
): boolean {
  if (typeof field?.placeAfterGroups === 'boolean') return field.placeAfterGroups;
  return Boolean(groupsFirst);
}

export function variationPlacesAfterGroups(variation: any, product: any): boolean {
  const variationField = variation?.variationField;
  const id = Number(variationField?.id);
  const catalog = (product?.independentVariationFields || []).find(
    (field: any) => Number(field?.id) === id,
  );
  return fieldPlacesAfterGroups(
    catalog || variationField,
    product?.groupsFirst,
  );
}

export function independentPlacementSides(
  fields: any[] | undefined,
  groupsFirst?: boolean | null,
): { hasBefore: boolean; hasAfter: boolean } {
  const list = Array.isArray(fields) ? fields : [];
  let hasBefore = false;
  let hasAfter = false;
  for (const field of list) {
    if (fieldPlacesAfterGroups(field, groupsFirst)) hasAfter = true;
    else hasBefore = true;
  }
  return { hasBefore, hasAfter };
}
