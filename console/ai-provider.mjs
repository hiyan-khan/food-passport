// Future providers return proposed fields and per-field evidence only.
// They never receive account data and cannot write, approve or publish.
export const aiEnrichment = Object.freeze({
  enabled:false,
  async propose(_input) { throw new Error('ai_enrichment_not_configured'); }
});
