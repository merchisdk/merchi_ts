/** Absent, null, and true keep the height and width inputs visible. */
export function embroideryShowsSize(
  field: { showEmbroiderySize?: boolean | null } | null | undefined,
): boolean {
  return field?.showEmbroiderySize !== false;
}
