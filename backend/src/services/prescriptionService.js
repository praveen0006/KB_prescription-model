const groq = require('../config/groq');
const gemini = require('../config/gemini');
const {
  extractTextFromImage,
  extractTextFromImageDetailed,
  extractTextFromPdf,
  validateImageQuality,
  preprocessImage,
} = require('../utils/ocr');
const {
  expandAbbreviations,
  parseFrequency,
} = require('../utils/abbreviationExpander');
const { matchWithRegistry } = require('../utils/pharmaRegistry');
const { parsePrescriptionPdfLocally } = require('../utils/pdfExtractor');
const { convertPdfToImages } = require('../utils/pdfToImage');
const fs = require('fs');
const path = require('path');

/**
 * Get system prompt for LLM
 */
function getSystemPrompt() {
  return `You are a medical prescription digitization expert. Extract structured information from prescription text in JSON format.
Return ONLY valid JSON with this structure:
{
  "patient_name": "string or null",
  "doctor_name": "string or null",
  "hospital_name": "string or null",
  "date": "YYYY-MM-DD or null",
  "medications": [
    {
      "medicine_name": "string",
      "dosage": "string or null",
      "frequency": "string or null",
      "duration": "string or null"
    }
  ],
  "notes": "string or null",
  "confidence": "number 0-1"
}`;
}

/**
 * Process prescription using Groq LLM (Primary)
 */
async function processWithGroq(userPrompt) {
  if (!groq) {
    throw new Error('Groq not configured');
  }

  const startTime = Date.now();
  const message = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL || 'mixtral-8x7b-32768',
    max_tokens: 2048,
    temperature: 0,   // deterministic output — same OCR text always yields same extraction
    seed: 42,         // reproducible across calls
    messages: [
      { role: 'system', content: getSystemPrompt() },
      { role: 'user', content: userPrompt }
    ],
  });

  const processingMs = Date.now() - startTime;
  const response = message.choices[0].message.content;

  return { response, processingMs, provider: 'groq' };
}


/**
 * Process prescription using Gemini LLM (Fallback)
 */
async function processWithGemini(userPrompt, filePath, fileType) {
  if (!gemini) {
    throw new Error('Gemini not configured');
  }

  const startTime = Date.now();
  const parts = [{ text: `${getSystemPrompt()}\n\n${userPrompt}` }];

  // Attach original image/PDF for multimodal recognition if available
  if (filePath && fileType && fs.existsSync(filePath)) {
    try {
      const fileBuffer = fs.readFileSync(filePath);
      let mimeType = 'image/jpeg';
      if (fileType === 'pdf') {
        mimeType = 'application/pdf';
      } else if (fileType === 'png') {
        mimeType = 'image/png';
      }
      parts.push({
        inlineData: {
          data: fileBuffer.toString('base64'),
          mimeType: mimeType
        }
      });
      console.log(`ðŸ“¸ Attached original ${fileType.toUpperCase()} to Gemini request for multimodal extraction`);
    } catch (e) {
      console.warn(`âš ï¸ Failed to attach ${fileType} to Gemini request:`, e.message);
    }
  }

  const message = await gemini.generateContent({
    contents: [
      {
        role: 'user',
        parts: parts,
      },
    ],
    generationConfig: {
      temperature: 0,  // deterministic output
    },
  });

  const processingMs = Date.now() - startTime;
  const response = message.response.text();

  return { response, processingMs, provider: 'gemini' };
}

/**
 * Process prescription with LLM fallback (Groq â†’ Gemini)
 */
async function processWithLLMFallback(userPrompt, filePath, fileType) {
  let lastError;

  // Check if LLM is disabled for testing
  if (process.env.DISABLE_LLM === 'true') {
    throw new Error('LLM processing disabled for testing (DISABLE_LLM=true)');
  }

  // Try Groq first
  if (groq && process.env.PRIMARY_LLM_PROVIDER !== 'gemini') {
    try {
      console.log('ðŸ“Š Attempting Groq LLM processing...');
      return await processWithGroq(userPrompt);
    } catch (error) {
      lastError = error;
      console.warn('âš ï¸  Groq failed:', error.message);
    }
  }

  // Fallback to Gemini (or try Gemini first if it is set as primary)
  if (gemini) {
    try {
      console.log(`ðŸ“Š Attempting Gemini LLM processing${process.env.PRIMARY_LLM_PROVIDER === 'gemini' ? '' : ' (fallback)'}...`);
      return await processWithGemini(userPrompt, filePath, fileType);
    } catch (error) {
      lastError = error;
      console.warn('âš ï¸  Gemini failed:', error.message);
    }
  }

  // If Gemini was primary and failed, try Groq as fallback
  if (groq && process.env.PRIMARY_LLM_PROVIDER === 'gemini') {
    try {
      console.log('ðŸ“Š Attempting Groq LLM processing (fallback)...');
      return await processWithGroq(userPrompt);
    } catch (error) {
      lastError = error;
      console.warn('âš ï¸  Groq failed:', error.message);
    }
  }

  throw new Error(`All LLM providers failed: ${lastError?.message || 'No providers configured'}`);
}

/**
 * Extract text with intelligent fallback strategy
 * Priority:
 * 1. Try OCR on original image
 * 2. If OCR fails, try OCR with preprocessing
 * 3. If still fails, use Gemini multimodal on original image
 * 4. If all fail, indicate manual entry required
 */
async function extractTextWithFallback(filePath, fileType, options = {}) {
  const enhancedPathHint = options.enhancedPath || null;
  const candidates = [];
  let extractedText = null;

  const scoreCandidate = (candidate) => {
    const confidence = Number.isFinite(candidate.confidence) ? candidate.confidence : 0;
    const charCount = Number.isFinite(candidate.charCount) ? candidate.charCount : 0;
    return (confidence * 1000) + Math.min(charCount, 500);
  };

  const preferCandidate = (currentBest, nextCandidate) => {
    if (!currentBest) return nextCandidate;
    if (!nextCandidate) return currentBest;

    // ALways strongly prefer Roboflow structural extraction if it found a meaningful amount of text
    if (nextCandidate.stage === 'ocr_roboflow' && nextCandidate.charCount > 20) {
      return nextCandidate;
    }
    if (currentBest.stage === 'ocr_roboflow' && currentBest.charCount > 20) {
      return currentBest;
    }

    const currentScore = scoreCandidate(currentBest);
    const nextScore = scoreCandidate(nextCandidate);

    if (nextScore > currentScore + 1) {
      return nextCandidate;
    }

    if (Math.abs(nextScore - currentScore) <= 1) {
      if ((nextCandidate.confidence || 0) > (currentBest.confidence || 0)) {
        return nextCandidate;
      }
      if ((nextCandidate.confidence || 0) === (currentBest.confidence || 0) && (nextCandidate.charCount || 0) > (currentBest.charCount || 0)) {
        return nextCandidate;
      }
    }

    return currentBest;
  };

  const addCandidate = (candidate) => {
    if (!candidate || !candidate.text) return;
    const normalized = {
      text: candidate.text,
      confidence: candidate.confidence || 0,
      charCount: candidate.charCount || 0,
      stage: candidate.stage,
      method: candidate.method,
      path: candidate.path || filePath,
    };
    candidates.push(normalized);
    console.log(`   â†³ Candidate ${normalized.stage}: conf=${normalized.confidence}, chars=${normalized.charCount}`);
  };

  let bestCandidate = null;

  // Stage 1: (Decommissioned - Roboflow support removed)

  // Stage 2: OCR on original image (Fallback if Roboflow failed/skipped)
  if (fileType !== 'pdf') {
    try {
      console.log('ðŸ”„ Stage 2: Extracting text with OCR (original image)...');
      const originalResult = await extractTextFromImageDetailed(filePath);
      addCandidate({
        ...originalResult,
        stage: 'ocr_original',
        method: 'tesseract',
      });
      bestCandidate = preferCandidate(bestCandidate, candidates[candidates.length - 1]);
    } catch (ocrError) {
      console.warn('âš ï¸  OCR original failed:', ocrError.message);
    }
  }

  // Stage 3: OCR on quality-enhanced image if available, otherwise preprocess and compare
  if (fileType !== 'pdf') {
    let enhancedPath = enhancedPathHint;

    if (!enhancedPath) {
      try {
        console.log('ðŸ”„ Stage 2: Extracting text with OCR + preprocessing (enhanced image)...');
        enhancedPath = await preprocessImage(filePath);
      } catch (ocrError) {
        console.warn('âš ï¸  OCR preprocessing failed:', ocrError.message);
      }
    }

    if (enhancedPath) {
      let shouldDeleteEnhanced = enhancedPath !== filePath;
      try {
        // noEnhance:true — image is already preprocessed, don't run enhancement pipeline again
        const enhancedResult = await extractTextFromImageDetailed(enhancedPath, null, { noEnhance: true });
        addCandidate({
          ...enhancedResult,
          stage: 'ocr_preprocessed',
          method: 'tesseract_enhanced',
          path: enhancedPath,
        });
        bestCandidate = preferCandidate(bestCandidate, candidates[candidates.length - 1]);
      } catch (ocrError) {
        console.warn('âš ï¸  OCR enhanced failed:', ocrError.message);
      } finally {
        if (shouldDeleteEnhanced) {
          fs.unlink(enhancedPath, () => {});
        }
      }
    }
  }

  if (bestCandidate && bestCandidate.text && bestCandidate.text.trim().length > 20) {
    const bestText = bestCandidate.text.trim();
    const bestConfidence = bestCandidate.confidence || 0;
    const bestCharCount = bestCandidate.charCount || bestText.length;
    console.log(`âœ… Best OCR candidate: ${bestCandidate.stage} (${bestCharCount} chars, conf=${bestConfidence})`);

    const confidentEnough = bestConfidence >= 25 && bestCharCount >= 20;
    if (confidentEnough) {
      return {
        extractedText: bestCandidate.text,
        stage: bestCandidate.stage,
        method: bestCandidate.method,
        ocrConfidence: bestConfidence,
        ocrCharCount: bestCharCount,
      };
    }

    console.warn('âš ï¸  Best OCR candidate is still weak; escalating to LLM fallback');
    return {
      extractedText: bestCandidate.text,
      stage: bestCandidate.stage,
      method: bestCandidate.method,
      ocrConfidence: bestConfidence,
      ocrCharCount: bestCharCount,
      useMultimodal: true,
    };
  }

  // Stage 3: Try PDF parser if it's a PDF
  if (fileType === 'pdf') {
    try {
      console.log('ðŸ”„ Stage 3: Extracting text from PDF...');
      extractedText = await extractTextFromPdf(filePath);
      
      if (extractedText && extractedText.trim().length > 20) {
        console.log(`âœ… PDF extraction: Success (${extractedText.trim().length} characters)`);
        return { extractedText, stage: 'pdf_extraction', method: 'pdf_parse' };
      } else {
        console.warn(`âš ï¸  PDF extraction: Insufficient text (${extractedText?.length || 0} chars)`);
      }
    } catch (pdfError) {
      console.warn('âš ï¸  PDF extraction failed:', pdfError.message);
    }
  }

  // Stage 4: Use Gemini Multimodal as fallback (send image/PDF directly to LLM)
  if (!extractedText || extractedText.trim().length < 20) {
    try {
      console.log('ðŸ”„ Stage 4: Using Gemini multimodal (sending image/PDF directly to LLM)...');
      
      // Return indicator that multimodal should be used
      return {
        extractedText: null,
        stage: 'gemini_multimodal',
        method: 'gemini_multimodal',
        useMultimodal: true,
      };
    } catch (error) {
      console.error('âŒ All OCR methods failed:', error.message);
      throw new Error('Cannot extract text: OCR failed and Gemini multimodal unavailable. Manual entry required.');
    }
  }

  // If we reach here with no text, indicate manual entry needed
  if (!extractedText) {
    console.error('âŒ All extraction methods exhausted. Manual entry required.');
    return {
      extractedText: null,
      stage: 'manual_entry_required',
      method: null,
      requiresManualEntry: true,
      errorMessage: 'Unable to extract prescription data automatically. Please enter patient information manually.',
    };
  }

  return { extractedText, stage: processingStage, method: 'ocr' };
}

function sanitizeMedicationName(rawName) {
  if (!rawName) return '';
  return String(rawName)
    .replace(/^[\s\-•*.:;,_]+/, '')
    .replace(/[\s\-•*.:;,_]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isLikelyMedicationName(name) {
  if (!name) return false;
  const normalized = sanitizeMedicationName(name);
  if (normalized.length < 3) return false;
  if (!/[A-Za-z]/.test(normalized)) return false;
  if (/^\d/.test(normalized)) return false;
  if (/^[\d\W]+$/.test(normalized)) return false;
  if (/[~!@#$%\^&*()_+=\[\]{}|\\;:"<>\?°`]/.test(normalized)) return false;

  // ── NEW: Reject Devanagari / Hindi / non-Latin script characters
  // e.g. "ww ०4८०५ gem fellomiag" — Devanagari digits contaminate the string
  if (/[\u0900-\u097F\u0600-\u06FF\u0980-\u09FF]/.test(normalized)) return false;

  // ── NEW: Reject obvious OCR sentence fragments from instruction text
  // Uses \b word boundaries for exact words, plus substring checks for OCR misspellings.
  const SENTENCE_WORDS = /\b(?:everybody|everyone|following|medication|medicine|advised|advice|kindly|please|ensure|should|maintain|distancing|hygiene|wearing|isolation|cough|fever|pain|symptoms|cold|treatment|continue|complete|course|take|taking|taken|upon|until|improve|improvement|recovery|rest|avoid|drink|water|fluids|food|diet|eat|eating|sleep|activity|ybody|uybody|sybody)\b/i;
  if (SENTENCE_WORDS.test(normalized)) return false;

  // Substring check for OCR-garbled medication/medicine misspellings (no word boundary needed)
  // e.g. "Aw Medheahon Ps" (Medheahon = garbled 'medication'), "madheadion", "macheaion"
  if (/medh|madh|mache|medhea|medica|edicine/i.test(normalized)) return false;
  // Reject OCR variants of COVID/covid instruction lines: "Govis", "Covis", "Covi"
  if (/^(?:govis|covis|covi|covid|covit|couid)$/i.test(normalized)) return false;

  // ── NEW: Reject strings with internal lowercase→uppercase transitions in any word
  // (OCR scrambling pattern). e.g. "pHRN" (p→H), "taKee" (a→K).
  // Real drug names: Paracetamol (P→a, consistent), CETRIZINE (ALL CAPS), CA-POL (all caps).
  // A single such word is a strong signal of garbled OCR — reject immediately.
  const words = normalized.split(/\s+/);
  const mixedCaseWords = words.filter(w => w.length > 3 && /[a-z][A-Z]/.test(w));
  if (mixedCaseWords.length >= 1) return false; // any mid-word lower→upper = OCR garbage

  const totalWordChars = words.join('').length;
  const avgWordLength = totalWordChars / words.length;
  if (avgWordLength < 3.5 && words.length > 1) return false;
  if (words.some(w => w.length === 1 && !/^[aibcdeABCDEK0-9]$/.test(w))) return false;
  if (/\.\s*\./.test(normalized) || /\.$/.test(normalized)) return false;
  if (/\s+-\s*|-\s+/g.test(normalized)) return false;

  const hasLongWord = words.some(w => w.length >= 5);
  // Skip registry check for: all-caps short names (ALER, ORS, ENO) = drug abbreviations
  const isAllCapsAbbrev = words.length === 1 && /^[A-Z]{3,6}$/.test(normalized);
  if (!hasLongWord && words.length > 1 && !isAllCapsAbbrev) {
    const registryMatch = matchWithRegistry(normalized);
    if (!registryMatch.matched) return false;
  }

  // Most real medicines are 1-4 words (e.g. "Tab Paracetamol 500 mg").
  // If it's 5+ words, it's almost certainly a garbled sentence from bad OCR.
  const wordCount = normalized.split(/\s+/).length;
  if (wordCount > 5) return false;

  const alphaChars = (normalized.match(/[A-Za-z]/g) || []).length;
  if (alphaChars < 4) return false;

  const digits = (normalized.match(/\d/g) || []).length;
  if (digits > 6) return false;

  if (/\b(?:and|or|for|with|takes|should|guideline|the|this|signature|signatune|dignalure|prescriber|patient|doctor|hospital|clinic|date|exacerbation|infections?|symptoms?|improve|appointment|routine|purpose|time|follow-up|isolation|distancing|hygiene|wearing|mask|residence|mbbs|md|ms|dm|mch|dnb|bcs|bsc|phd|diploma|surgeon|physician|consultant|stmt|users?|replacement|replace|trauma|joints?|specialists?|child(?:ren)?|newborn|new\s+born|pediatrician|address(?:es)?|qualifications?|degrees?|dch|provisional|diagnosis|occupation|qccupations?|married|gender|sex|age|years?|months?|registration|card|casualty|emergency|accident)\b/i.test(normalized)) return false;

  // Reject medication names that start with person/doctor title prefixes.
  // e.g. "Dr. Sachin Kumar SG" — the doctor header line leaking into medication extraction.
  if (/^(?:Dr\.?|Prof\.?|Mr\.?|Mrs\.?|Ms\.?|Miss\.?|Shri\.?|Smt\.?|Sri\.?)\s/i.test(normalized)) return false;

  // Allow Tab/Syp/Cap/Inj PREFIX only when followed by a real drug name (e.g. "Tab Ibuprofen", "Syp ALER")
  // Only reject bare unit/route words when they appear ALONE (no drug name after)
  if (/^(?:mg|mcg|ml|g|gm|puff|drop|route|ind)\b/i.test(normalized)) return false;
  if (/^(?:tablet|tab|cap|capsule|syrup|syp|inj|inhaler|injection|inhalation|solution|spray|drops|cream|gel|ointment|lotion|patch)$/i.test(normalized)) return false; // single device/form word alone

  const hardNoise = /\b(?:tel|phone|fax|email|www|http|sector|road|street|rohini|delhi|registration|society|institute|centre|center|contact|tower|estate|phase|gurugram|gurgaon|noida|mumbai|bangalore|chennai|kolkata|royalton|princeton)\b/i;
  if (hardNoise.test(normalized)) return false;

  // Reject route-of-administration terms that appear as column values in PDF tables
  if (/^(?:oral|topical|inhalation|inhaled|intravenous|subcutaneous|intramuscular|ophthalmic|rectal|sublingual|transdermal|nasal|parenteral|enteral)$/i.test(normalized)) return false;

  // Reject diagnosis / indication categories — table column values, not medication names
  if (/^(?:hypertension|diabetes|asthma|infections?|bacterial|viral|fungal|hyperlipidemia|hypercholesterolemia|allergies?|indications?|diagnos\w*|refills?|obesity|copd|arthritis|name|needed|as|frequency|dosage|duration)$/i.test(normalized)) return false;
  if (/^type$/i.test(normalized)) return false; // "Type" alone = part of "Type 2 diabetes"

  // Reject obvious garbled OCR: triple consecutive vowels (e.g. "Naliie", "Mediiiine")
  if (/[aeiou]{3,}/i.test(normalized)) return false;

  // Reject words with 5+ characters and NO vowels at all — pure consonant clusters = OCR garble
  // (e.g. "CCEBDM", "DLRLA", "PDVY" from qualification lines misread as drug names)
  if (words.some(w => w.length >= 5 && !/[aeiou]/i.test(w))) return false;

  // Reject period-space pattern = sentence fragment, not a drug name
  // e.g. "Place. YE DLRLA PADV" — the ".\s" signals end-of-sentence structure
  if (/\.\s/.test(normalized)) return false;

  return true;
}

function filterValidMedications(medications = []) {
  return medications
    .map((med) => ({
      ...med,
      medicine_name: sanitizeMedicationName(med.medicine_name),
    }))
    .filter((med) => isLikelyMedicationName(med.medicine_name));
}

function computeLocalConfidence({ medications = [], patientName, doctorName, hospitalName, date, hadRegions }) {
  const medCount = medications.length;
  const structuredCount = [patientName, doctorName, hospitalName, date].filter(Boolean).length;
  const qualityMeds = medications.filter((m) => m.db_matched || m.dosage || m.frequency || m.duration).length;

  let score = hadRegions ? 0.42 : 0.28;
  score += Math.min(medCount, 4) * 0.08;
  score += Math.min(structuredCount, 4) * 0.04;
  score += Math.min(qualityMeds, 3) * 0.03;

  if (medCount === 0) {
    score -= 0.12;
  }

  return Math.max(0.1, Math.min(0.92, Number(score.toFixed(2))));
}

/**
 * Geometrically parses prescription regions (YOLO + Tesseract) without LLMs
 */
async function parsePrescriptionGeometrically(filePath, fileType, ocrEngine = 'tesseract') {
  console.log(`ðŸ¤– Running Pure OCR + YOLO Geometric Parser (Zero-LLM)... FileType: ${fileType}, OCR: ${ocrEngine}`);
  const startTime = Date.now();

  // 1. Handle PDFs (bypass YOLO/Roboflow initially since they only accept images)
  if (fileType === 'pdf') {
    console.log('ðŸ“„ File is PDF. Parsing with pdf-parse + local structured extractor...');
    const pdfText = await extractTextFromPdf(filePath);
    
    // Check if the PDF has no selectable text (scanned PDF)
    const isScanned = !pdfText || pdfText.trim().length < 20;
    
    if (isScanned) {
      console.log('ðŸ“„ Scanned PDF detected. Attempting automatic local image extraction...');
      try {
        const pageImages = await convertPdfToImages(filePath);
        if (pageImages && pageImages.length > 0) {
          console.log(`âœ… Extracted ${pageImages.length} page images. Processing ALL pages in PARALLEL...`);

          // â”€â”€ PARALLEL page processing â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
          const pageResults = await Promise.all(
            pageImages.map(async (imgPath, p) => {
              console.log(`   âš™ï¸ Page ${p + 1} starting...`);
              try {
                return await parsePrescriptionGeometrically(imgPath, 'png', ocrEngine);
              } catch (pageErr) {
                console.warn(`âš ï¸ Failed to process page ${p + 1}:`, pageErr.message);
                return null;
              }
            })
          );

          let patientName = null;
          let doctorName = null;
          let hospitalName = null;
          let date = null;
          const medications = [];

          for (const pageResult of pageResults) {
            if (!pageResult) continue;
            if (pageResult.patient_name  && !patientName)  patientName  = pageResult.patient_name;
            if (pageResult.doctor_name   && !doctorName)   doctorName   = pageResult.doctor_name;
            if (pageResult.hospital_name && !hospitalName) hospitalName = pageResult.hospital_name;
            if (pageResult.date          && !date)         date         = pageResult.date;
            if (pageResult.medications?.length > 0) medications.push(...pageResult.medications);
          }

          // Clean up temp page images
          pageImages.forEach(img => {
            try { if (fs.existsSync(img)) fs.unlinkSync(img); } catch {}
          });

          const processed = postProcessPrescriptionData({
            patient_name: patientName,
            doctor_name: doctorName,
            hospital_name: hospitalName,
            date,
            medications,
            notes: `Digitized locally across ${pageImages.length} pages using PDF Image Extractor + Tesseract (No LLM).`,
          });

          return {
            ...processed,
            confidence_score:  0.85,
            review_required:   true,
            llm_provider_used: 'none_local_models_pdf_extracted',
            extraction_method: 'tesseract_pdf_pages',
            extraction_stage:  'ocr_full_page',
            ocr_patient_name:  patientName,
            ocr_doctor_name:   doctorName,
            ocr_hospital_name: hospitalName,
            ocr_date:          date,
            processing_ms:     Date.now() - startTime,
          };
        }
      } catch (err) {
        console.warn('âš ï¸ PDF page image extraction failed:', err.message);
      }
    }


    // Default to structured text parsing if it is not a scanned PDF (or if extraction failed)
    const parsed = parsePrescriptionPdfLocally(pdfText);
    return {
      ...parsed,
      notes: isScanned 
        ? "⚠️  Scanned PDF detected! Pure Local Mode failed to extract text from images inside PDFs. Please: 1. Switch to Hybrid (LLM Fallback) mode, OR 2. Save it as a 'Searchable PDF' in ABBYY FineReader."
        : parsed.notes,
      ocr_patient_name: parsed.patient_name,
      ocr_doctor_name: parsed.doctor_name,
      ocr_hospital_name: parsed.hospital_name,
      ocr_date: parsed.date,
      confidence_score: isScanned ? 0.0 : 0.85,
      review_required: true,
      llm_provider_used: 'none_local_models_pdf',
      processing_ms: Date.now() - startTime,
      extraction_method: 'pdf_structured_only',
      extraction_stage: 'ocr_fallback'
    };
  }
  
  // 2. Full-page OCR → parseWithRegex (no YOLO/Roboflow)
  console.log('⚡ Running full-page OCR (Tesseract only, no YOLO)...');

  // Use detailed result so we can mine medications from BOTH the original AND enhanced image texts.
  // This prevents losing medications that are visible in raw OCR but not in the enhanced image
  // (e.g. CETRIZINE appears in the raw OCR of 105.jpg but the enhanced image misses it).
  const ocrResult = await extractTextFromImageDetailed(filePath, ocrEngine);
  const fullText  = ocrResult.text;   // best overall text (used for header fields)
  const parsed    = parseWithRegex(fullText);

  // Also parse the non-winning text and merge any medications it found that the best text missed
  const altText = ocrResult.originalText !== fullText ? ocrResult.originalText
                : ocrResult.enhancedText !== fullText  ? ocrResult.enhancedText
                : null;
  // Merge medications from the alternate eng+hin OCR (registry-confirmed only — lower quality)
  if (altText) {
    const altParsed = parseWithRegex(altText);
    for (const med of (altParsed.medications || [])) {
      const alreadyFound = parsed.medications.some(
        m => m.medicine_name.toLowerCase() === med.medicine_name.toLowerCase()
      );
      if (!alreadyFound) {
        const registryCheck = matchWithRegistry(med.medicine_name);
        if (registryCheck.matched) {
          const canonicalName = registryCheck.matchedName || med.medicine_name;
          console.log(`💊 Alternate OCR confirmed by registry: ${med.medicine_name} → ${canonicalName}`);
          parsed.medications.push({ ...med, medicine_name: canonicalName });
        }
      }
    }
  }

  // Merge medications from the English-only OCR pass (drug-suffix confirmed).
  // This catches drug names that eng+hin Tesseract misses (e.g. CETRIZINE in 105.jpg).
  // Gate: the medication name must end with a known pharmaceutical suffix.
  const DRUG_SUFFIX_RE = /(?:rizine|cetine|trizine|zepam|barbital|olol|sartan|pril|statin|zole|mycin|cillin|prazole|oxacin|mab|nib|terol|semide|lukast|mide|codone|morphine|tramadol|dine|pine|vir)$/i;
  const engOnlyText = ocrResult.englishOnlyText;
  if (engOnlyText && engOnlyText !== fullText) {
    const engParsed = parseWithRegex(engOnlyText);
    for (const med of (engParsed.medications || [])) {
      const alreadyFound = parsed.medications.some(
        m => m.medicine_name.toLowerCase() === med.medicine_name.toLowerCase()
      );
      if (!alreadyFound && DRUG_SUFFIX_RE.test(sanitizeMedicationName(med.medicine_name))) {
        console.log(`💊 English-only OCR drug suffix match: ${med.medicine_name}`);
        parsed.medications.push(med);
      }
    }
  }


  const filteredMedications = filterValidMedications(parsed.medications || []);

  const confidence = computeLocalConfidence({
    medications:  filteredMedications,
    patientName:  parsed.patient_name,
    doctorName:   parsed.doctor_name,
    hospitalName: parsed.hospital_name,
    date:         parsed.date,
    hadRegions:   false,
  });

  const reviewRequired =
    confidence < 0.75 ||
    !parsed.patient_name ||
    !parsed.doctor_name  ||
    !parsed.date         ||
    filteredMedications.some(m => !m.dosage && !m.frequency);

  const processed = postProcessPrescriptionData({
    patient_name:  parsed.patient_name,
    doctor_name:   parsed.doctor_name,
    hospital_name: parsed.hospital_name,
    date:          parsed.date,
    medications:   filteredMedications,
    notes:         'Digitized locally using Tesseract OCR (No LLM, No YOLO).',
  });

  return {
    ...processed,
    confidence_score:  confidence,
    review_required:   reviewRequired,
    llm_provider_used: 'none_local_models',
    processing_ms:     Date.now() - startTime,
    extraction_method: 'tesseract_regex_only',
    extraction_stage:  'ocr_full_page',
    ocr_patient_name:  parsed.patient_name,
    ocr_doctor_name:   parsed.doctor_name,
    ocr_hospital_name: parsed.hospital_name,
    ocr_date:          parsed.date,
  };
}

async function processPrescriptionWithLLM(filePath, fileType, languageHint = 'en', disableLlm = false, ocrEngine = 'tesseract') {
  // If LLM is disabled, we run the geometric parser directly.
  if (disableLlm) {
    console.log(`🤖 Zero-LLM mode: Tesseract OCR + regex parser (engine: ${ocrEngine}).`);
    return await parsePrescriptionGeometrically(filePath, fileType, ocrEngine);
  }

  // LLM enabled: try local OCR first, fall back to LLM only if nothing useful was found
  try {
    console.log(`🤖 Attempting local Tesseract OCR first (engine: ${ocrEngine})...`);
    const result = await parsePrescriptionGeometrically(filePath, fileType, ocrEngine);

    const hasMedications  = result?.medications?.length > 0;
    const hasStructured   = !!(result?.doctor_name || result?.patient_name || result?.hospital_name || result?.date);

    if (hasMedications) {
      console.log(`✅ Local OCR extracted ${result.medications.length} medication(s). Skipping LLM.`);
      return result;
    }
    if (hasStructured) {
      console.log(`✅ Local OCR found structured header fields (doctor/patient/hospital/date). Skipping LLM.`);
      return result;
    }
    console.log('⚠️ Local OCR found nothing useful. Falling back to LLM processing...');
  } catch (err) {
    console.warn('âš ï¸ Local OCR model failed. Falling back to LLM processing:', err.message);
  }

  let extractionResult;
  let llmProvider = null;
  let processingMs = 0;
  const startTime = Date.now();
  const originalFilePath = filePath;
  let workingFilePath = filePath;

  try {
    // Validate image quality if image file
    let qualityResult = null;
    if (fileType !== 'pdf') {
      try {
        qualityResult = await validateImageQuality(filePath);
        // If validator returned an enhanced path, use it for subsequent processing
        if (qualityResult && qualityResult.enhancedPath) {
          console.log('ðŸ“ˆ Using enhanced image produced by quality pipeline:', qualityResult.enhancedPath);
          workingFilePath = qualityResult.enhancedPath;
        }
      } catch (qErr) {
        // Re-throw critical validation errors
        if (qErr.code === 'IMAGE_TOO_BLURRY' || qErr.code === 'LOW_QUALITY' || qErr.code === 'LOW_CONTRAST') {
          throw qErr;
        }
        console.warn('âš ï¸ Image quality check failed but continuing:', qErr.message);
      }
    }

    // ==================== TEXT EXTRACTION ====================
    // Try OCR with intelligent fallback
    extractionResult = await extractTextWithFallback(originalFilePath, fileType, { enhancedPath: workingFilePath !== originalFilePath ? workingFilePath : null });

    // ==================== MANUAL ENTRY REQUIRED ====================
    if (extractionResult.requiresManualEntry) {
      console.log('ðŸ“‹ Manual entry required - returning placeholder response');
      return {
        patient_name: null,
        doctor_name: null,
        hospital_name: null,
        date: null,
        medications: [],
        notes: extractionResult.errorMessage,
        confidence_score: 0.0,
        review_required: true,
        llm_provider_used: 'manual_entry_required',
        processing_ms: Date.now() - startTime,
        extraction_method: 'none',
        extraction_stage: 'manual_entry_required',
        ocr_confidence_score: extractionResult.ocrConfidence ?? null,
        ocr_char_count: extractionResult.ocrCharCount ?? null,
        ocr_stage: extractionResult.stage ?? null,
        ocr_method: extractionResult.method ?? null,
        error_manual_entry_needed: true,
      };
    }

    // ==================== GEMINI MULTIMODAL PROCESSING ====================
    if (extractionResult.useMultimodal) {
      console.log('ðŸ“Š Using Gemini multimodal for image analysis...');
      
      try {
        // Read file and convert to base64
        const fileBuffer = fs.readFileSync(filePath);
        const fileBase64 = fileBuffer.toString('base64');
        let mimeType = 'image/jpeg';
        if (fileType === 'pdf') {
          mimeType = 'application/pdf';
        } else if (fileType === 'png') {
          mimeType = 'image/png';
        }

        // Call Gemini with the file
        const multimodalPrompt = `${getSystemPrompt()}\n\nAnalyze this prescription ${fileType === 'pdf' ? 'document' : 'image'} and extract the structured information.`;
        
        const result = await processWithGemini(multimodalPrompt, originalFilePath, fileType);
        llmProvider = result.provider;
        processingMs = result.processingMs;
          const ocrStructuredData = postProcessPrescriptionData(parseWithRegex(extractionResult.extractedText || ''));
          const ocrMedicationPreview = ocrStructuredData.medications || [];
          const ocrStructuredConfidence = extractionResult.ocrConfidence ?? 0;

        // Parse response
        let parsedData;
        try {
          const jsonMatch = result.response.match(/\{[\s\S]*\}/);
          if (!jsonMatch) {
            throw new Error('No JSON found in Gemini response');
          }
          parsedData = JSON.parse(jsonMatch[0]);
        } catch (parseError) {
          console.error('Failed to parse Gemini multimodal response:', result.response);
          throw new Error('Failed to extract prescription data from image');
        }

        // Post-process data
        const processedData = postProcessPrescriptionData(parsedData);

        return {
          ...processedData,
          confidence_score: parsedData.confidence || 0.75,
          review_required: processedData.review_required,
          llm_provider_used: llmProvider,
              ocr_patient_name: ocrStructuredData.patient_name,
              ocr_doctor_name: ocrStructuredData.doctor_name,
              ocr_hospital_name: ocrStructuredData.hospital_name,
              ocr_date: ocrStructuredData.date,
              ocr_medications: ocrMedicationPreview,
              ocr_notes: ocrStructuredData.notes,
              ocr_review_required: ocrStructuredData.review_required,
              ocr_structured_confidence: ocrStructuredConfidence,
          processing_ms: processingMs,
          extraction_method: 'gemini_multimodal',
          extraction_stage: 'gemini_multimodal',
          ocr_confidence_score: extractionResult.ocrConfidence ?? null,
          ocr_char_count: extractionResult.ocrCharCount ?? null,
          ocr_stage: extractionResult.stage ?? null,
          ocr_method: extractionResult.method ?? null,
        };
      } catch (multimodalError) {
        console.error('Gemini multimodal failed:', multimodalError.message);
        return {
          patient_name: null,
          doctor_name: null,
          hospital_name: null,
          date: null,
          medications: [],
          notes: 'Image analysis failed. Please enter data manually.',
          confidence_score: 0.0,
          review_required: true,
          llm_provider_used: 'manual_entry_required',
          processing_ms: Date.now() - startTime,
          extraction_method: 'none',
          extraction_stage: 'manual_entry_required',
          ocr_confidence_score: extractionResult.ocrConfidence ?? null,
          ocr_char_count: extractionResult.ocrCharCount ?? null,
          ocr_stage: extractionResult.stage ?? null,
          ocr_method: extractionResult.method ?? null,
          error_manual_entry_needed: true,
        };
      }
    }

    // ==================== NORMAL OCR â†’ LLM PROCESSING ====================
    // We have extracted text, now process with LLM
    const userPrompt = `Extract prescription information from this text:\n\n${extractionResult.extractedText}`;

    let parsedData;
    try {
      // Call LLM with fallback (Groq â†’ Gemini)
      const { response, processingMs: llmMs, provider } = await processWithLLMFallback(userPrompt, filePath, fileType);
      llmProvider = provider;
      processingMs += llmMs;

      // Parse response
      try {
        // Extract JSON from response (handle cases where LLM wraps it in markdown)
        const jsonMatch = response.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          throw new Error('No JSON found in response');
        }
        parsedData = JSON.parse(jsonMatch[0]);
      } catch (error) {
        console.error(`Failed to parse ${provider} response:`, response);
        throw new Error('Failed to parse prescription data');
      }
    } catch (llmError) {
      // ==================== LLM UNAVAILABLE - USE REGEX FALLBACK ====================
      console.warn(`âš ï¸  LLM processing failed: ${llmError.message}`);
      console.warn('ðŸ”„ Falling back to regex-based parsing...');
      
      // Try to parse with regex from current extraction
      parsedData = parseWithRegex(extractionResult.extractedText);
      llmProvider = 'none'; // No LLM provider used
      
      // If no medications found and we're using Stage 1 OCR, try Stage 2 preprocessing
      if (parsedData.medications.length === 0 && extractionResult.stage === 'ocr_original' && fileType !== 'pdf') {
        console.log('âš ï¸  No medications found in Stage 1 OCR text - trying Stage 2 with preprocessing...');
        try {
          const preprocessedPath = await preprocessImage(originalFilePath);
          const enhancedText = await extractTextFromImage(preprocessedPath);
          fs.unlink(preprocessedPath, () => {});
          
          if (enhancedText && enhancedText.trim().length > 20) {
            console.log(`âœ… Trying regex parsing on Stage 2 preprocessed text (${enhancedText.trim().length} characters)...`);
            parsedData = parseWithRegex(enhancedText);
            extractionResult.stage = 'ocr_preprocessed';
            extractionResult.method = 'tesseract_enhanced';
          }
        } catch (stage2Error) {
          console.warn('âš ï¸  Stage 2 preprocessing failed:', stage2Error.message);
          // Continue with Stage 1 results
        }
      }
      
      processingMs = Date.now() - startTime;

      // Boost confidence if we extracted good amount of medications via regex
      let regexConfidence = 0.4;
      if (parsedData.medications.length >= 2) {
        regexConfidence = 0.65; // Better confidence when 2+ meds found
      } else if (parsedData.medications.length === 1) {
        regexConfidence = 0.50; // Moderate confidence for 1 med
      }

      // Post-process data
      const processedData = postProcessPrescriptionData(parsedData);

      return {
        ...processedData,
        confidence_score: regexConfidence,
        review_required: regexConfidence < 0.75, // Less strict review requirement if good extraction
        llm_provider_used: llmProvider,
        processing_ms: processingMs,
        extraction_method: extractionResult.method,
        extraction_stage: extractionResult.stage,
        ocr_confidence_score: extractionResult.ocrConfidence ?? null,
        ocr_char_count: extractionResult.ocrCharCount ?? null,
        ocr_stage: extractionResult.stage ?? null,
        ocr_method: extractionResult.method ?? null,
        error_message: 'LLM unavailable - data extracted using advanced OCR pattern matching',
      };
    }

    // Post-process data
    const processedData = postProcessPrescriptionData(parsedData);

    return {
      ...processedData,
      confidence_score: parsedData.confidence || 0.85,
      review_required: processedData.review_required,
      llm_provider_used: llmProvider,
      processing_ms: processingMs,
      extraction_method: extractionResult.method,
      extraction_stage: extractionResult.stage,
      ocr_confidence_score: extractionResult.ocrConfidence ?? null,
      ocr_char_count: extractionResult.ocrCharCount ?? null,
      ocr_stage: extractionResult.stage ?? null,
      ocr_method: extractionResult.method ?? null,
    };
  } catch (error) {
    console.error('Prescription processing error:', error);
    throw error;
  }
}

/**
 * Basic regex-based prescription parsing (fallback when LLM is unavailable)
 */
function parseWithRegex(extractedText) {
  console.log('🔍 Using regex-based parsing (no LLM available)...');
  if (extractedText) {
    console.log('📄 Extracted text preview:', extractedText.substring(0, 300));
  }

  const text = (extractedText || '').replace(/\r\n/g, '\n');
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  const data = {
    patient_name: null,
    doctor_name: null,
    hospital_name: null,
    date: null,
    medications: [],
    notes: null,
    confidence: 0.4,
  };

  // ── Helpers ─────────────────────────────────────────────────────────────

  // Words that are never a real name
  const NOISE_WORDS = /^(?:Information|Details|List|ID|Name|Report|Record|Profile|Summary|Chart|History|Form|Sheet|Card|Date|Prescription|Medication|Medicine|Doctor|Hospital|Clinic|Signature|License|Address|Contact|Phone|Tel|Fax|Email|Ref|Note|Age|Sex|Gender|Weight|Height|Allergies|Diagnosis|Instructions|Refills|Route)$/i;

  function cleanName(raw) {
    if (!raw) return null;
    // Remove trailing punctuation, leading bullets/symbols
    let s = raw.replace(/^[•\-\*«»=:|]+/, '').replace(/[,.:;]+$/, '').trim();
    // Remove markdown artifacts
    s = s.replace(/\[|\]/g, '').trim();
    // Reject obvious header-like captures
    const rejectWords = /(Medicine|Prescription|Medication|List|Signature|Prescriber|Patient|Preseriber|Contact|Information|Details)/i;
    if (s.length < 2 || NOISE_WORDS.test(s) || rejectWords.test(s)) return null;
    // Capitalize each word
    return s.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  // Institution + doctor-title guard — used only when extracting PATIENT names.
  // Hospital names and doctor names must NOT go through this check.
  function isValidPersonName(candidate) {
    if (!candidate) return false;
    // Reject institution names: a patient is a person, not a hospital
    if (/\b(?:hospital|hospitals|clinic|clinics|institute|centre|center|medical|health\s*care|nursing\s*home|pharmacy|dispensary)\b/i.test(candidate)) return false;
    // Reject if starts with a doctor title — would duplicate the doctor field
    if (/^(?:Dr\.?|Prof\.?|Shri\.?|Smt\.?)\s/i.test(candidate)) return false;
    return true;
  }

  function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Comprehensive date parser — handles numeric and textual formats
  function parseDate(raw) {
    if (!raw) return null;
    const MONTHS = {
      january:'01',jan:'01',february:'02',feb:'02',march:'03',mar:'03',
      april:'04',apr:'04',may:'05',june:'06',jun:'06',july:'07',jul:'07',
      august:'08',aug:'08',september:'09',sep:'09',sept:'09',
      october:'10',oct:'10',november:'11',nov:'11',december:'12',dec:'12',
    };

    // Validate a candidate date — rejects impossible values like year 4225 or day 91
    function validateDate(yyyy, mm, dd) {
      const y = parseInt(yyyy, 10);
      const m = parseInt(mm, 10);
      const d = parseInt(dd, 10);
      if (y < 1900 || y > 2100) return false; // plausible prescription year range
      if (m < 1 || m > 12) return false;
      if (d < 1 || d > 31) return false;
      return true;
    }

    // Textual: October 8, 2024 | Jan 15 2024
    const textual = raw.match(
      /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})[,\s]+(\d{4})\b/i
    );
    if (textual) {
      const m = MONTHS[textual[1].toLowerCase()];
      const yyyy = textual[3], dd = textual[2];
      if (validateDate(yyyy, m, dd)) {
        return `${yyyy}-${m}-${dd.padStart(2,'0')}`;
      }
    }
    // Numeric: YYYY-MM-DD | DD/MM/YYYY | DD-MM-YYYY
    const numeric = raw.match(/(\d{1,4})[\-\/](\d{1,2})[\-\/](\d{2,4})/);
    if (numeric) {
      let [,a,b,c] = numeric;
      let yyyy, mm, dd;
      if (a.length === 4) { yyyy=a; mm=b; dd=c; }
      else if (c.length === 4) { yyyy=c; mm=b; dd=a; }
      else { yyyy=`20${c}`; mm=b; dd=a; }
      if (validateDate(yyyy, mm, dd)) {
        return `${yyyy}-${mm.padStart(2,'0')}-${dd.padStart(2,'0')}`;
      }
      return null; // impossible date — discard rather than store garbage
    }
    return null;
  }

  // ── 1. PATIENT NAME ──────────────────────────────────────────────────────
  const PATIENT_PATTERNS = [
    // Labeled patterns: "Patient Name: John Smith"
    /(?:patient\s*name|patient|\bpt\b\.?)\s*[:=\-]?\s*([A-Za-z][A-Za-z\s\.]{2,40}?)(?:\s*(?:\n|,|\||\bDOB\b|\bAge\b|\bSex\b|\bID\b))/i,
    /(?:name\s+of\s+patient|name)\s*[:=\-]?\s*([A-Za-z][A-Za-z\s\.]{2,40}?)(?:\s*(?:\n|,|\||\bDOB\b|\bAge\b))/i,
    /(?:^|[\s\u2022o\-\*])\s*Patient\s*Name\s*[:\-]?\s*([A-Za-z][A-Za-z\s\.]{2,40})/i,
    /(?:Mr\.?|Mrs\.?|Ms\.?|Miss\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})/,
    /«\s*Patient\s*Name\s*:\s*([A-Za-z][A-Za-z\s\.]{2,40})/i,
    // Sir Ganga Ram / CGHS style: "To, Patient Name" on first lines
    /(?:^|\n)\s*(?:To[,.]?\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\s*(?:\n|,)/,
    // "Pt\/Name:" or "Patient:"
    /\bPt\.?\s*[:\/]\s*([A-Za-z][A-Za-z\s\.]{2,35}?)(?:\s*\n|\s*,|\s*Age|\s*DOB)/i,
  ];
  for (const p of PATIENT_PATTERNS) {
    const m = text.match(p);
    if (m && m[1]) {
      const candidate = cleanName(m[1]);
      // Extra guard: patient must be a person, not a hospital or doctor
      if (candidate && isValidPersonName(candidate)) {
        data.patient_name = candidate;
        break;
      }
    }
  }

  // ── 2. DOCTOR NAME ───────────────────────────────────────────────────────
  const DOCTOR_PATTERNS = [
    /(?:dr\.?|doctor|physician|consultant|prescribed\s+by|prescriber(?:'s)?\s+name)\s*[:=\-]?\s*([A-Za-z][A-Za-z\s\.\-]{2,50}?)(?:\s*(?:\n|,|\bLic|\bPTR|\bMD\b|\bMBBS|\bDept|\bSpecial))/i,
    /(?:prescriber|preseriber|preseriber names|prescriber names|doctor)\s*[:=\-]?\s*([A-Za-z][A-Za-z\s\.]{2,60})/i,
    /(?:Dr\.?)\s*([A-Z][A-Za-z\-]+(?:\s+[A-Z][A-Za-z\-]+){0,3})/i,
  ];
  for (const p of DOCTOR_PATTERNS) {
    const m = text.match(p);
    if (m && m[1]) {
      const candidate = cleanName(m[1]);
      if (candidate) { data.doctor_name = candidate; break; }
    }
  }
  // Also look for "Dr. Firstname Lastname" anywhere
  if (!data.doctor_name) {
    const drMatch = text.match(/\bDr\.?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})/);
    if (drMatch) data.doctor_name = cleanName('Dr. ' + drMatch[1]);
  }

  // ── 3. HOSPITAL / CLINIC ─────────────────────────────────────────────────
  const HOSP_PATTERNS = [
    /([A-Z][A-Za-z0-9\s\.,&\-']{3,40}(?:Hospital|Clinic|Medical Centre|Medical Center|Health Center|Institute|Research|Hosp|Clin|Hospi))\b/i,
    /(?:hospital|clinic|medical\s+cent(?:er|re)|health\s+cent(?:er|re))\s*[:=\-]?\s*([A-Za-z0-9][A-Za-z0-9\s\.,&]{3,40})/i,
    /A\s+Unit\s+of\s+([A-Za-z0-9\s\.,&\-']{3,40})/i,
  ];
  for (const p of HOSP_PATTERNS) {
    const m = text.match(p);
    if (m && m[1]) {
      const candidate = cleanName(m[1]);
      if (candidate) { data.hospital_name = candidate; break; }
    }
  }

  // ── 4. DATE ──────────────────────────────────────────────────────────────
  // Try labeled date first, then scan whole text
  const DATE_LABEL_RE = /(?:date\s+of\s+prescription|prescription\s+date|date\s+written|date)\s*[:=\-]\s*(.{3,30})/i;
  const labelMatch = text.match(DATE_LABEL_RE);
  if (labelMatch) data.date = parseDate(labelMatch[1]);
  if (!data.date) data.date = parseDate(text); // scan full text for any date

  // ── 5. MEDICATIONS ───────────────────────────────────────────────────────
  const DOSAGE_RE = /(\d+(?:\.\d+)?\s*(?:mg|mcg|μg|g|gm|ml|mL|units?|iu|tablet|tab|tabs|cap|caps|capsule|puff|puffs|drop|drops|mcg))/i;
  const FREQ_RE = /\b(once\s+daily|twice\s+daily|three\s+times\s+a\s+day|3\s+times\s+a\s+day|four\s+times\s+daily|once|twice|OD|O\.D\.|BD|B\.D\.|BID|B\.I\.D\.|TID|T\.I\.D\.|QID|Q\.I\.D\.|TDS|HS|SOS|PRN|as\s+needed|every\s+\d+\s+hours?|\d+x\s+daily)\b/i;

  function addMed(name, dosage, frequency, duration) {
    const key = sanitizeMedicationName(name).toLowerCase();
    if (!key || key.length < 3) return;
    
    // Check if name is in noise list
    if (/\b(?:and|or|for|with|takes|should|guideline|the|this|signature|signatune|dignalure|prescriber|patient|doctor|hospital|clinic|date|administration|route|dosage|frequency|indication|indications|details|refills|refill|instruction|information|notes?|follow-up|history|allergies|oral|bacterial|hypertension|viral|fungal|diabetes|asthma|type|indication|topical|inhalation|name|inhaler|injection|as|needed|as\s+needed|place|street|road|here|there|above|below|please|kindly|dear|sir|madam|regd|reg|regn)\b/i.test(key)) return;
    if (!isLikelyMedicationName(name)) return;

    // Prefix/suffix match (e.g. "Albuterol" vs "Albuterol Inhaler")
    const existingIdx = data.medications.findIndex(m => {
      const mKey = m.medicine_name.toLowerCase();
      return mKey === key || (mKey.length > 5 && (mKey.startsWith(key) || key.startsWith(mKey)));
    });

    if (existingIdx !== -1) {
      const existing = data.medications[existingIdx];
      // Update name to the longer/more specific one
      if (name.length > existing.medicine_name.length) {
        existing.medicine_name = cleanMedicineName(name);
      }
      if (!existing.dosage && dosage) existing.dosage = dosage;
      if (!existing.frequency && frequency) existing.frequency = frequency;
      if (!existing.duration && duration) existing.duration = duration;
      return;
    }

    data.medications.push({
      medicine_name: cleanMedicineName(name),
      dosage: dosage || null,
      frequency: frequency || null,
      duration: duration || null,
    });
  }

  function cleanMedicineName(name) {
    return name.trim().split(/\s+/).map(w => {
      if (/^[A-Za-z]/.test(w)) {
        return w.charAt(0).toUpperCase() + w.slice(1);
      }
      return w;
    }).join(' ');
  }

  function extractDosageFrequency(line) {
    if (!line) return { dosage: null, frequency: null, duration: null };
    let dosage = null;
    let frequency = null;
    let duration = null;

    const durMatch = line.match(/for\s+(\d+\s*(?:days?|weeks?|months?))/i);
    if (durMatch) duration = durMatch[1];

    const dMatch = line.match(DOSAGE_RE);
    if (dMatch) dosage = dMatch[1];

    const fMatch = line.match(FREQ_RE);
    if (fMatch) frequency = fMatch[1];

    if (!dosage) {
      const rev = line.match(/(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|tablet|tab|caps?))\s*[,;\-]?\s*(?:([A-Za-z]{1,4})\b)/i);
      if (rev) dosage = rev[1];
    }

    if (frequency) frequency = frequency.replace(/\./g, '').trim();

    return { dosage, frequency, duration };
  }

  // A. Unified Line Context Scanner (Row-by-Row, Bullet, Scanned PDF Wrapped layout)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextLine = lines[i+1] || null;

    // Bullet matching
    // Handle bullet matching where bullet might be a dash, star, o, or 'e' (Tesseract bullet)
    const bulletMatch = line.match(/^(?:[•\-\*«»o]|e\b|\d+[.)])\s*([A-Za-z][A-Za-z0-9\s\-]+?)\s*(?:[:=\-]\s*|\s+)\s*(.+)$/i);
    if (bulletMatch) {
      const heading = bulletMatch[1].trim();
      const rest = bulletMatch[2].trim();
      
      // Skip metadata headers
      if (!/^(?:Patient|Doctor|Hospital|Date|Allergies|Current|Medical|History|Prescriber|License|Address|Contact|Refills|Additional|Instructions|Notes?|Follow-Up)$/i.test(heading)) {
        const { dosage, frequency, duration } = extractDosageFrequency(rest);
        addMed(heading, dosage, frequency, duration);
        continue;
      }
    }

    // Clean of bullet/prefix
    let cleanLine = line.replace(/\|/g, ' ').trim();
    cleanLine = cleanLine.replace(/^(?:[•\-\*«»o]|e\b|\d+[.)])\s*/i, '').trim();
    cleanLine = cleanLine.replace(/^[^A-Za-z]+/g, '').trim();
    if (cleanLine.length < 3) continue;

    // Skip section headers unless they have medications inside
    const headerWords = /^(?:Patient|Doctor|Hospital|Date|Signature|Prescription|Medicine List|Medication Details|Information|Notes|Instructions|Follow-Up|Prescriber Information|Additional Instructions)/i;
    let textToParse = cleanLine;
    const labelMatch = cleanLine.match(/^(?:Current\s+Medications|Medications|Medication|Prescribed|Rx)\s*[:=-]\s*(.+)$/i);
    if (labelMatch) {
      textToParse = labelMatch[1].trim();
    } else {
      if (headerWords.test(cleanLine) && !/\b(?:mg|mcg|ml|tablet|tab|caps?|units|puff|drops)\b/i.test(cleanLine)) {
        continue;
      }
    }

    // Capture name (up to first digit or end of line)
    const nameMatch = textToParse.match(/^([A-Za-z][A-Za-z\s\.\-]{1,40}?)(?=\s*\d|$)/);
    if (!nameMatch) continue;

    const originalName = nameMatch[1].trim();
    let possibleName = originalName;
    
    // Check if next line contains wrapped letters (e.g. "Atorvastati" + "n") or keywords (e.g. "Albuterol" + "Inhaler")
    if (nextLine) {
      const cleanNext = nextLine.replace(/^(?:[•\-\*«»o]|e\b|\d+[.)])\s*/i, '').trim();
      if (/^[a-z]$/.test(cleanNext)) {
        possibleName += cleanNext;
      } else if (/^inhaler\b/i.test(cleanNext) && /albuterol/i.test(possibleName)) {
        possibleName += ' Inhaler';
      }
    }

    // Dosage & Frequency parsing
    const combinedContext = textToParse + ' ' + (nextLine || '');
    let dosage = null;
    let frequency = null;
    let duration = null;

    // Check if there is a number right after the original medicine name
    const numMatch = textToParse.match(new RegExp('^' + escapeRegExp(originalName) + '\\s+(\\d+(?:\\.\\d+)?)\\s*(mg|mcg|ml|g|gm|tablet|tab|caps?|puff|drops)?\\b', 'i'));
    if (numMatch) {
      const val = numMatch[1];
      const unit = numMatch[2];
      if (unit) {
        dosage = val + ' ' + unit;
      } else {
        const unitMatch = combinedContext.match(/\b(mg|mcg|ml|g|gm|tablet|tab|caps?|puff|drops)\b/i);
        if (unitMatch) {
          dosage = val + ' ' + unitMatch[1];
        } else {
          dosage = val;
        }
      }
    } else {
      const dMatch = combinedContext.match(DOSAGE_RE);
      if (dMatch) dosage = dMatch[1];
    }

    // Frequency
    const fMatch = combinedContext.match(FREQ_RE);
    if (fMatch) {
      frequency = fMatch[1];
    } else {
      if (/3\s+times\s+a/i.test(combinedContext) && /\bday\b/i.test(combinedContext)) {
        frequency = '3 times a day';
      } else if (/twice/i.test(combinedContext) && /\bday\b/i.test(combinedContext)) {
        frequency = 'twice a day';
      } else if (/once/i.test(combinedContext) && /\bdaily\b/i.test(combinedContext)) {
        frequency = 'once daily';
      }
    }

    // Duration
    const durMatch = combinedContext.match(/for\s+(\d+\s*(?:days?|weeks?|months?))/i);
    if (durMatch) duration = durMatch[1];

    addMed(possibleName, dosage, frequency, duration);
  }

  // A2. Indian Hospital Prescription Scanner (TAB/CAP/SYP/INJ prefix lines)
  // Tolerant of OCR errors: TAB→TAR/TAS/TAE/TA8, SYRUP→yup/syp/syr
  // Does NOT anchor to line start — handles leading noise like "i TAB Vitamin C"
  // Examples matched:
  //   "TAR   CETRIZINE 10mg Once"   (TAB→TAR, OCR error)
  //   "i TAB Vitamin C He olay"     (leading 'i' noise)
  //   "+ yup ALER 2/8 Lg"           (SYRUP→yup, OCR error)
  const RX_PREFIX_RE = /(?:TA[BRSEb8]\b|CA[PB]\b|TABLET|CAPSULE|SYRUP|TAB|CAP|SYP|INJ|OINT|CREAM|GEL|yup|syp|syr)\s+([A-Za-z][A-Za-z0-9\-\/\. ]{2,35})(?:\s+(\d[\d\.]*\s*(?:mg|mcg|ml|g|gm|IU|units?|tbsp|tsp)?))?/i;

  for (const line of lines) {
    const m = line.match(RX_PREFIX_RE);
    if (!m) continue;

    let drugName = m[1].trim();
    // Strip everything from first digit onward (dosage absorbed by greedy match)
    drugName = drugName.replace(/\s+\d.*$/, '').trim();
    // Strip trailing OCR brackets/noise: "[0" "]" etc.
    drugName = drugName.replace(/[\[\]{(|\\\/]+.*$/, '').trim();
    // Strip trailing common short OCR words (He, Ke, etc.)
    drugName = drugName.replace(/\s+(?:He|Ke|Re|Le|La|Lo|de|pe|ne|oo|oe|of|or|a)\s*$/i, '').trim();
    // Strip trailing lone single/double char
    drugName = drugName.replace(/\s+\S{1,2}$/i, '').trim();

    if (!drugName || drugName.length < 3) continue;
    if (!isLikelyMedicationName(drugName)) continue;

    // Extract dosage from the full line separately (greedy match ate it)
    const { dosage: lineDosage, frequency, duration } = extractDosageFrequency(line);

    addMed(drugName, lineDosage, frequency, duration);
  }

  // B. Column-oriented or Row-by-row Table Reconstruction
  // Runs ALWAYS so it can enrich dosage/frequency for medications found by section A
  // in table-format PDFs. Groups {name, dosage, freq, duration} per drug entry so
  // a dosage line always belongs to the PRECEDING drug name, never to another by index.
  {
    const tblEntries = []; // [{ name, dosage, freq, duration }]
    let inTable = false;
    const tableLines = [];

    const TABLE_HEADER_RE = /^(?:Medication\s+(?:Name|Details|List)?|Medicine\s+Name|Drug\s+Name|Name|Medicat.*)$/i;
    const TABLE_END_RE    = /^(?:Additional|Instructions|Notes?|Prescriber\s+Signature|Patient\s+Notes|Allergies|Current\s+Medications)$/i;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (TABLE_HEADER_RE.test(line)) {
        inTable = true;
        continue;
      }
      if (TABLE_END_RE.test(line) && inTable) {
        inTable = false;
        break;
      }
      if (inTable) {
        tableLines.push(line);
      }
    }

    // Determine if tableLines is column-oriented
    const isColumnOriented = (() => {
      if (tableLines.length < 6) return false;
      // If we see typical column headers (e.g. Dosage, Frequency, Route) on separate lines
      // and we have a bunch of dosage values grouped after name values
      let hasDosageHeader = false;
      let hasFreqHeader = false;
      for (const line of tableLines) {
        if (/^(?:Dosage|Dose|Dosag)$/i.test(line)) hasDosageHeader = true;
        if (/^(?:Frequency|Freq)$/i.test(line)) hasFreqHeader = true;
      }
      return hasDosageHeader || hasFreqHeader;
    })();

    if (isColumnOriented) {
      console.log('📊 Column-oriented table detected. Parsing columns...');
      const names = [];
      const dosages = [];
      const frequencies = [];

      const COL_HEADER_RE   = /^(?:Frequency|Dosage|Dose|Duration|Route|Indication|Instructions?|Refills?|Route\s+of\s+Administration|Indications?|Remarks?|Dosag|Freq|Route.*|Indic.*|Administration)$/i;
      const DIAG_ROUTE_RE   = /^(?:Oral|Inhalation|Topical|IV|IM|SC|Bacterial|Infections?|Type\s*\d|Diabetes|Hypertension|Hyperlipidemia|Asthma|COPD)$/i;
      const FREQ_LINE_RE    = /^(?:once\s+daily|twice\s+a?\s*day|three\s+times|3\s+times|as\s+needed|morning|afternoon|evening|BD|TID|OD|HS|SOS|every|\d+x)/i;
      const DOSAGE_ONLY_RE  = /^\d+\.?\d*\s*(?:mg|mcg|g|gm|ml|units?|IU|puffs?|drops?|tablet|tab|cap)?\s*$/i;
      const UNIT_ONLY_RE    = /^(?:mcg|mg|gm|ml|IU)$/i;

      let currentSection = 'names';

      for (const line of tableLines) {
        if (COL_HEADER_RE.test(line) || DIAG_ROUTE_RE.test(line)) {
          if (/Dosag|Dose/i.test(line)) {
            currentSection = 'dosages';
          } else if (/Freq/i.test(line)) {
            currentSection = 'frequencies';
          }
          continue;
        }

        if (currentSection === 'names') {
          if (names.length > 0 && (/^[a-z]/.test(line) || /^(?:Inhaler|Injection|Solution|Cream|Gel|Syrup|Drops?|Spray)$/i.test(line))) {
            const space = /^(?:Inhaler|Injection|Solution|Cream|Gel|Syrup|Drops?|Spray)$/i.test(line) ? ' ' : '';
            names[names.length - 1] += space + line;
          } else {
            names.push(line);
          }
        } else if (currentSection === 'dosages') {
          if (dosages.length > 0 && UNIT_ONLY_RE.test(line)) {
            dosages[dosages.length - 1] += ' ' + line;
          } else if (DOSAGE_ONLY_RE.test(line)) {
            dosages.push(line);
          }
        } else if (currentSection === 'frequencies') {
          if (frequencies.length > 0 && /^day$/i.test(line) && frequencies[frequencies.length - 1] === '3 times a') {
            frequencies[frequencies.length - 1] += ' ' + line;
          } else if (/^3\s+times\s+a$/i.test(line)) {
            frequencies.push(line);
          } else if (FREQ_LINE_RE.test(line)) {
            frequencies.push(line);
          }
        }
      }

      for (let i = 0; i < names.length; i++) {
        tblEntries.push({
          name: names[i],
          dosage: dosages[i] || null,
          freq: frequencies[i] || null,
          duration: null
        });
      }
    } else {
      // Row-by-row fallback state machine
      let cur = null;
      let seenDataRow = false;
      let freqPartial = '';

      const FREQ_LINE_RE    = /^(?:once\s+daily|twice\s+a?\s*day|three\s+times|3\s+times|as\s+needed|morning|afternoon|evening|BD|TID|OD|HS|SOS|every|\d+x)/i;
      const DOSAGE_ONLY_RE  = /^\d+\.?\d*\s*(?:mg|mcg|g|gm|ml|units?|IU|puffs?|drops?|tablet|tab|cap)?\s*$/i;
      const UNIT_ONLY_RE    = /^(?:mcg|mg|gm|ml|IU)$/i;
      const COL_HEADER_RE   = /^(?:Frequency|Dosage|Dose|Duration|Route|Indication|Instructions?|Refills?|Route\s+of\s+Administration|Indications?|Remarks?)$/i;
      const DIAG_ROUTE_RE   = /^(?:Oral|Inhalation|Topical|IV|IM|SC|Bacterial|Infections?|Type\s*\d|Diabetes|Hypertension|Hyperlipidemia|Asthma|COPD)$/i;

      function emitCur() {
        if (cur && cur.name && cur.name.length >= 3) {
          tblEntries.push({ ...cur });
          seenDataRow = true;
        }
        cur = null;
      }

      for (const line of tableLines) {
        if (COL_HEADER_RE.test(line) || DIAG_ROUTE_RE.test(line)) continue;

        if (UNIT_ONLY_RE.test(line)) {
          if (cur && cur.dosage && !/[a-z]/.test(cur.dosage.slice(-3))) cur.dosage += ' ' + line;
          continue;
        }
        if (DOSAGE_ONLY_RE.test(line)) {
          if (cur && !cur.dosage) cur.dosage = line.trim();
          continue;
        }
        const durMatch = line.match(/^(\d+\s*(?:days?|weeks?|months?))$/i);
        if (durMatch) {
          if (cur && !cur.duration) cur.duration = durMatch[1];
          continue;
        }
        if (/^3\s+times\s+a$/i.test(line)) { freqPartial = '3 times a'; continue; }
        if (/^day$/i.test(line) && freqPartial === '3 times a') {
          if (cur && !cur.freq) cur.freq = '3 times a day';
          freqPartial = '';
          continue;
        }
        if (FREQ_LINE_RE.test(line)) {
          freqPartial = '';
          if (cur && !cur.freq) cur.freq = line.trim();
          continue;
        }
        if (cur && (/^[a-z]/.test(line) || /^(?:Inhaler|Injection|Solution|Cream|Gel|Syrup|Drops?|Spray)$/i.test(line))) {
          const space = /^(?:Inhaler|Injection|Solution|Cream|Gel|Syrup|Drops?|Spray)$/i.test(line) ? ' ' : '';
          cur.name += space + line;
          continue;
        }
        emitCur();
        cur = { name: line.trim(), dosage: null, freq: null, duration: null };
      }
      emitCur();
      if (freqPartial && tblEntries.length > 0 && !tblEntries[tblEntries.length - 1].freq) {
        tblEntries[tblEntries.length - 1].freq = freqPartial;
      }
    }

    // Enrich existing medications (from section A) or add new ones if not already present
    for (const entry of tblEntries) {
      const sanitized = sanitizeMedicationName(entry.name).toLowerCase();
      const existingMed = data.medications.find(m => {
        const mKey = m.medicine_name.toLowerCase();
        return mKey === sanitized
          || (mKey.length > 5 && (mKey.startsWith(sanitized.split(' ')[0]) || sanitized.startsWith(mKey.split(' ')[0])));
      });

      if (existingMed) {
        if (!existingMed.dosage    && entry.dosage)    existingMed.dosage    = entry.dosage;
        if (!existingMed.frequency && entry.freq)      existingMed.frequency = entry.freq;
        if (!existingMed.duration  && entry.duration)  existingMed.duration  = entry.duration;
      } else {
        addMed(entry.name, entry.dosage, entry.freq, entry.duration);
      }
    }
  }

  return data;
}


/**
 * Post-process prescription data
 */
function postProcessPrescriptionData(data) {
  const medications = (data.medications || []).map((med) => {
    const expandedFrequency = med.frequency ? parseFrequency(med.frequency) : null;
    const registryMatch = matchWithRegistry(med.medicine_name);
    return {
      medicine_name: med.medicine_name,
      dosage: med.dosage || null,
      frequency: expandedFrequency,
      duration: med.duration || null,
      db_matched: registryMatch.db_matched,
    };
  });

  const reviewRequired =
    !data.patient_name ||
    !data.doctor_name ||
    !data.date ||
    medications.some((m) => !m.dosage || !m.frequency) ||
    (data.confidence || 0.85) < 0.75;

  return {
    patient_name: data.patient_name || null,
    doctor_name: data.doctor_name || null,
    hospital_name: data.hospital_name || null,
    date: data.date || null,
    medications,
    notes: data.notes || null,
    review_required: reviewRequired,
  };
}

/**
 * Get prescription job status
 */
async function getPrescriptionJobStatus(jobId) {
  // This will be implemented with database query
  // Placeholder for now
  return {
    job_id: jobId,
    status: 'processing',
  };
}

module.exports = {
  processPrescriptionWithLLM,
  postProcessPrescriptionData,
  getPrescriptionJobStatus,
  // Export regex parser for offline evaluation and tooling
  parseWithRegex,
};

