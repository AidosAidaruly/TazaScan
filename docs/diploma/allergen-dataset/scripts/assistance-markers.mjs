export const assistedNote = 'tazascan:ai-assisted-development-v1';
export const exposedFamilyNote = 'tazascan:assistance-exposed-family-v1';
export const assistanceProvenance = 'tazascan:annotation-assistance-v1';
export const assistedRecordKey = id => `record:${id}`;
export const isAssistanceExposure = entry => Array.isArray(entry?.provenance) && entry.provenance.includes(assistanceProvenance);

const notes = record => Array.isArray(record.annotation?.notes) ? record.annotation.notes : [];
export const hasAssistanceMarker = record => notes(record).some(note => note === assistedNote || note === exposedFamilyNote);
export const hasDirectAssistance = record => notes(record).includes(assistedNote);

export function invalidAssistanceMarker(record) {
  const reserved = notes(record).filter(note => typeof note === 'string' &&
    /^tazascan:(?:ai-assisted-development|assistance-exposed-family)/iu.test(note.trim()));
  return reserved.length > 1 || reserved.some(note => note !== assistedNote && note !== exposedFamilyNote);
}
