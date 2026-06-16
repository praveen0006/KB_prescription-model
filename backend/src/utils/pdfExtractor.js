/**
 * Specialized Local PDF Extractor
 * Parses structured text layers from searchable PDFs (like those output by ABBYY FineReader)
 */

function parsePrescriptionPdfLocally(rawText) {
  console.log('📄 Running Dedicated Offline PDF Parser...');
  
  const data = {
    patient_name: null,
    doctor_name: null,
    hospital_name: null,
    date: null,
    medications: [],
    notes: 'Parsed locally using structured offline PDF model.',
    confidence: 0.9,
  };

  const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  // 1. Extract Key-Value Metadata (Patient, Doctor, Hospital, Date)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Patient Name
    if (!data.patient_name) {
      const patientMatch = line.match(/(?:patient\s*name|patient|name|pt\.?)\s*[:=-]\s*([A-Za-z\s\.]+)/i);
      if (patientMatch) {
        data.patient_name = patientMatch[1].trim();
        continue;
      }
    }

    // Doctor / Prescriber Name
    if (!data.doctor_name) {
      const doctorMatch = line.match(/(?:prescriber\s*name|doctor\s*name|doctor|dr\.?|prescriber)\s*[:=-]\s*([A-Za-z\s\.]+)/i);
      if (doctorMatch && !doctorMatch[1].toLowerCase().includes('your name')) {
        data.doctor_name = doctorMatch[1].trim();
        continue;
      }
    }

    // Hospital / Clinic Name
    if (!data.hospital_name) {
      const hospitalMatch = line.match(/(?:hospital|clinic|medical\s*center)\s*[:=-]\s*([A-Za-z0-9\s\.,&]+)/i);
      if (hospitalMatch) {
        data.hospital_name = hospitalMatch[1].trim();
        continue;
      }
    }

    // Date
    if (!data.date) {
      const dateMatch = line.match(/(?:date(?:\s*of\s*prescription)?)\s*[:=-]\s*([A-Za-z0-9\s,\/\-]+)/i);
      if (dateMatch) {
        data.date = parsePdfDate(dateMatch[1].trim());
        continue;
      }
    }
  }

  // 2. Extract Tabular Medication Details
  // Scans for lines that look like table rows (e.g. Amoxicillin 500 mg 3 times a day)
  const knownMeds = [];
  
  // Clean known common PDF headings
  const skipKeywords = ['medication name', 'dosage', 'frequency', 'route of administration', 'refills', 'indications', 'patient information', 'prescriber information', 'medication details', 'additional instructions'];

  for (const line of lines) {
    const isHeading = skipKeywords.some(kw => line.toLowerCase().includes(kw));
    if (isHeading) continue;

    // Check if line contains a known medication pattern
    // e.g. "Amoxicillin 500 mg 3 times a day Oral Bacterial" or "Metformin 500 mg Twice a day"
    const medRegex = /^([A-Za-z\s\-]+?)\s+(\d+\s*(?:mg|g|ml|mcg|tablet|cap|capsule|units|IU))\s+(.+)$/i;
    const match = line.match(medRegex);

    if (match) {
      const medName = match[1].trim();
      const dosage = match[2].trim();
      const rest = match[3].trim();

      // Split the rest by common delimiters or look for frequencies
      let frequency = null;
      let duration = null;

      // Extract frequency from the rest of the line (e.g. "3 times a day", "Twice a day", "Once daily")
      const freqMatch = rest.match(/(\d+\s*times\s*(?:a|per)\s*(?:day|week|month)|once\s*daily|twice\s*a\s*day|twice\s*daily|thrice\s*daily|once\s*a\s*day|as\s*needed|OD|BD|TID|QID|HS)/i);
      if (freqMatch) {
        frequency = freqMatch[0].trim();
      }

      // Extract duration if present
      const durationMatch = rest.match(/(?:for\s+)?(\d+\s*(?:days|weeks|months|d|w|m))/i);
      if (durationMatch) {
        duration = durationMatch[1].trim();
      }

      knownMeds.push({
        medicine_name: medName,
        dosage: dosage,
        frequency: frequency || rest.split(/\s{2,}/)[0], // fallback to next block if regex fails
        duration: duration,
        db_matched: false
      });
    }
  }

  data.medications = knownMeds;
  return data;
}

/**
 * Helper to parse various date formats into YYYY-MM-DD
 */
function parsePdfDate(dateStr) {
  try {
    const parsed = Date.parse(dateStr);
    if (!isNaN(parsed)) {
      return new Date(parsed).toISOString().split('T')[0];
    }
  } catch (e) {
    // ignore
  }
  return dateStr;
}

module.exports = {
  parsePrescriptionPdfLocally
};
