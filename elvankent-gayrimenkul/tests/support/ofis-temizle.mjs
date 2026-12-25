/**
 * Test ofisini siler. Türü yazılı elle uzatması olan ofis API'den silinemez (subscription_extension_guard); ofis silme betiğinin
 * izni (karays.ofis_silme) yalnız bu işlemde verilir. Yalnız yerel veritabanı; adres denetimi çağırandadır.
 */
export const ofisSilSql = (ids) => ids.map((id) => `begin; set local karays.ofis_silme = '${id}'; delete from public.organizations where id = '${id}'; commit;`).join('\n');
