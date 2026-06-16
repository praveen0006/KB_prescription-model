/**
 * Abbreviation & Medical Phrase Expansion
 */

const MEDICAL_ABBREVIATIONS = {
  'od': 'once daily',
  'bd': 'twice daily',
  'tds': 'three times daily',
  'qid': 'four times daily',
  'ac': 'before food',
  'pc': 'after food',
  'hs': 'at bedtime',
  'am': 'in the morning',
  'pm': 'in the evening',
  'sos': 'as needed',
  'stat': 'immediately',
  'iv': 'intravenous',
  'im': 'intramuscular',
  'sc': 'subcutaneous',
  'po': 'by mouth',
  'qh': 'every hour',
  'q2h': 'every 2 hours',
  'q4h': 'every 4 hours',
  'q6h': 'every 6 hours',
  'q8h': 'every 8 hours',
  'q12h': 'every 12 hours',
};

/**
 * Expand medical abbreviations and phrases
 */
function expandAbbreviations(text) {
  if (!text) return text;

  let expanded = text.toLowerCase();
  
  for (const [abbr, expansion] of Object.entries(MEDICAL_ABBREVIATIONS)) {
    const regex = new RegExp(`\\b${abbr}\\b`, 'gi');
    expanded = expanded.replace(regex, expansion);
  }

  return expanded.charAt(0).toUpperCase() + expanded.slice(1);
}

/**
 * Parse frequency from prescription text
 */
function parseFrequency(frequencyText) {
  if (!frequencyText) return null;

  const text = frequencyText.toLowerCase();
  
  // Check for common patterns
  if (text.includes('once') || text.includes('od') || text.includes('1 time') || text.includes('1x')) return 'Once daily';
  if (text.includes('twice') || text.includes('bd') || text.includes('2 times') || text.includes('2x') || text.includes('bid')) return 'Twice daily';
  if (text.includes('three') || text.includes('3 times') || text.includes('tds') || text.includes('3x') || text.includes('tid')) return 'Three times daily';
  if (text.includes('four') || text.includes('4 times') || text.includes('qid') || text.includes('4x')) return 'Four times daily';
  if (text.includes('every 12 hours') || text.includes('q12h')) return 'Every 12 hours';
  if (text.includes('every 8 hours') || text.includes('q8h')) return 'Every 8 hours';
  if (text.includes('every 6 hours') || text.includes('q6h')) return 'Every 6 hours';
  if (text.includes('every 4 hours') || text.includes('q4h')) return 'Every 4 hours';
  if (text.includes('as needed') || text.includes('sos') || text.includes('prn')) return 'As needed';

  return frequencyText.charAt(0).toUpperCase() + frequencyText.slice(1).toLowerCase();
}

/**
 * Get timing instructions from abbreviations
 */
function getTimingInstructions(abbreviation) {
  if (!abbreviation) return { timing: 'Anytime', description: '' };

  const text = abbreviation.toLowerCase();

  if (text.includes('ac')) {
    return { timing: 'Before food', description: 'Take 30 minutes before meals' };
  }
  if (text.includes('pc')) {
    return { timing: 'After food', description: 'Take 30 minutes after meals' };
  }
  if (text.includes('hs')) {
    return { timing: 'At bedtime', description: 'Take before sleep' };
  }

  return { timing: 'Anytime', description: '' };
}

module.exports = {
  expandAbbreviations,
  parseFrequency,
  getTimingInstructions,
  MEDICAL_ABBREVIATIONS,
};
