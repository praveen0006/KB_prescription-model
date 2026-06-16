/**
 * Indian Pharmaceutical Registry Matching
 * Maps medicine names to CDSCO/Jan Aushadhi approved drugs
 */

// Sample database - In production, use API integration with CDSCO registry
const INDIAN_PHARMA_REGISTRY = {
  'paracetamol 650mg': { name: 'Paracetamol 650mg', cdsco: true, generic: true },
  'paracetamol 500mg': { name: 'Paracetamol 500mg', cdsco: true, generic: true },
  'ibuprofen 400mg': { name: 'Ibuprofen 400mg', cdsco: true, generic: true },
  'aspirin 75mg': { name: 'Aspirin 75mg', cdsco: true, generic: true },
  'metformin 500mg': { name: 'Metformin 500mg', cdsco: true, generic: true },
  'atenolol 50mg': { name: 'Atenolol 50mg', cdsco: true, generic: true },
  'lisinopril 10mg': { name: 'Lisinopril 10mg', cdsco: true, generic: true },
  'amlodipine 5mg': { name: 'Amlodipine 5mg', cdsco: true, generic: true },
  'omeprazole 20mg': { name: 'Omeprazole 20mg', cdsco: true, generic: true },
  'amoxicillin 500mg': { name: 'Amoxicillin 500mg', cdsco: true, generic: true },
};

/**
 * Match medicine name with Indian registry
 */
function matchWithRegistry(medicineName) {
  if (!medicineName) return { matched: false, db_matched: false };

  const normalizedName = medicineName.toLowerCase().trim();

  // Exact match
  if (INDIAN_PHARMA_REGISTRY[normalizedName]) {
    return {
      matched: true,
      db_matched: true,
      medicine: INDIAN_PHARMA_REGISTRY[normalizedName],
      matchType: 'exact',
    };
  }

  // Fuzzy match (simple substring matching)
  for (const [key, value] of Object.entries(INDIAN_PHARMA_REGISTRY)) {
    if (normalizedName.includes(key) || key.includes(normalizedName)) {
      return {
        matched: true,
        db_matched: true,
        medicine: value,
        matchType: 'fuzzy',
      };
    }
  }

  return { matched: false, db_matched: false };
}

/**
 * Validate drug-to-drug interactions (placeholder)
 */
function checkInteractions(medications) {
  // In production, integrate with a proper drug interaction database
  return {
    interactions: [],
    warnings: [],
  };
}

module.exports = {
  matchWithRegistry,
  checkInteractions,
  INDIAN_PHARMA_REGISTRY,
};
