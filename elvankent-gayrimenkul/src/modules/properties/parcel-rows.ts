export interface Parcel {
  block: string | null;
  parcel: string | null;
}

/** Ada / parsel satırları: boş değer satır olmaz, ikisi de boşsa null */
export function parcelRows(row: { block_no?: string | null; parcel_no?: string | null } | null | undefined): Parcel | null {
  const block = row?.block_no?.trim() || null;
  const parcel = row?.parcel_no?.trim() || null;
  return block || parcel ? { block, parcel } : null;
}
