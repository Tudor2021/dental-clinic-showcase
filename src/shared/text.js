// "Crișan Ștefan" → "crisan stefan": for searching without diacritics.
export const foldText = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // ă â î ș ț and cedilla variants ş ţ
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const patientSearchName = (p) => foldText(`${p.lastName ?? ''} ${p.firstName ?? ''}`);
