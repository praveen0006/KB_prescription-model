const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const {
  createPrescriptionJob,
  getPrescriptionJob,
  updatePrescriptionJob,
} = require('../models/PrescriptionJob');
const { processPrescriptionWithLLM } = require('../services/prescriptionService');
const { extractTextFromImage, extractTextWithTrOCR, extractTextWithPaddleOCR } = require('../utils/ocr');

// Configure multer
const uploadDir = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE || 20971520) },
  fileFilter: (req, file, cb) => {
    const allowedFormats = (process.env.ALLOWED_FORMATS || 'jpg,jpeg,png,pdf').split(',');
    const ext = path.extname(file.originalname).toLowerCase().slice(1);
    
    if (!allowedFormats.includes(ext)) {
      return cb(new Error(`Invalid file format. Allowed: ${allowedFormats.join(', ')}`));
    }
    cb(null, true);
  },
});

/**
 * POST /v1/prescriptions/digitize
 * Ingest prescription file and start processing
 */
async function digitizePrescription(req, res) {
  try {
    // Validate file upload
    if (!req.file) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'File is required',
      });
    }

    const jobId = `rxd_${uuidv4().substring(0, 8)}`;
    const filePath = req.file.path;
    const fileType = path.extname(req.file.originalname).toLowerCase().slice(1);
    const languageHint = req.body.language_hint || 'en';
    const disableLlm = req.body.disable_llm === 'true' || req.body.disable_llm === true;
    const ocrEngine = req.body.ocr_engine || 'tesseract';

    // Create job in database
    await createPrescriptionJob(jobId, req.userId, req.file.originalname, 'queued');

    // Process prescription asynchronously
    processAsync(jobId, filePath, fileType, languageHint, disableLlm, ocrEngine);

    // Return immediately with 202 Accepted
    return res.status(202).json({
      job_id: jobId,
      status: 'queued',
      poll_url: `/v1/prescriptions/jobs/${jobId}`,
      estimated_seconds: 8,
    });
  } catch (error) {
    console.error('Digitization error:', error);
    
    // Handle specific errors synchronously
    if (error.code === 'IMAGE_TOO_BLURRY' || error.code === 'LOW_CONTRAST') {
      return res.status(400).json({
        error: error.code,
        message: error.message,
      });
    }

    res.status(500).json({
      error: 'PROCESSING_FAILED',
      message: 'Failed to initiate prescription processing',
    });
  }
}

/**
 * Process prescription asynchronously
 */
async function processAsync(jobId, filePath, fileType, languageHint, disableLlm, ocrEngine = 'tesseract') {
  try {
    // Update status to processing
    await updatePrescriptionJob(jobId, { status: 'processing' });

    // Process with LLM (Groq or Gemini)
    const result = await processPrescriptionWithLLM(filePath, fileType, languageHint, disableLlm, ocrEngine);

    // Save results to database
    await updatePrescriptionJob(jobId, {
      status: 'completed',
      patient_name: result.patient_name,
      doctor_name: result.doctor_name,
      hospital_name: result.hospital_name,
      date: result.date,
      medications: result.medications,
      notes: result.notes,
      confidence_score: result.confidence_score,
      ocr_confidence_score: result.ocr_confidence_score,
      ocr_char_count: result.ocr_char_count,
      ocr_stage: result.ocr_stage,
      ocr_method: result.ocr_method,
      ocr_patient_name: result.ocr_patient_name,
      ocr_doctor_name: result.ocr_doctor_name,
      ocr_hospital_name: result.ocr_hospital_name,
      ocr_date: result.ocr_date,
      ocr_medications: result.ocr_medications,
      ocr_notes: result.ocr_notes,
      ocr_review_required: result.ocr_review_required,
      ocr_structured_confidence: result.ocr_structured_confidence,
      review_required: result.review_required,
      llm_provider_used: result.llm_provider_used,
      processing_ms: result.processing_ms,
      extraction_stage: result.extraction_stage,
      extraction_method: result.extraction_method,
      ocr_engine_used: ocrEngine,
    });
  } catch (error) {
    console.error('Async processing error:', error);
    await updatePrescriptionJob(jobId, {
      status: 'failed',
      error_message: error.message,
    });
  } finally {
    // Always clean up the uploaded file — success or failure
    try {
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (cleanupErr) {
      console.warn('⚠️ Failed to delete upload file:', cleanupErr.message);
    }
  }
}

/**
 * POST /v1/prescriptions/ocr-diagnose
 * Diagnostic endpoint to see exactly what Tesseract extracts (raw output)
 */
async function diagnoseOCR(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'File is required',
      });
    }

    const filePath = req.file.path;
    console.log(`\n🔍 OCR DIAGNOSTIC TEST: ${req.file.originalname}`);
    console.log(`📁 File: ${filePath}`);

    // Get image metadata
    const sharp = require('sharp');
    const metadata = await sharp(filePath).metadata();
    console.log(`📊 Image metadata: ${metadata.width}x${metadata.height}, ${metadata.format}`);

    // Extract raw Tesseract text
    console.log('\n1️⃣  Raw Tesseract Extraction (original image):');
    const Tesseract = require('tesseract.js');
    const result1 = await Tesseract.recognize(filePath, 'eng+hin');
    const rawText1 = result1.data.text;
    console.log(`✅ Raw text length: ${rawText1.length} chars`);
    console.log(`Preview: ${rawText1.substring(0, 200)}`);

    // Try with preprocessing
    console.log('\n2️⃣  Tesseract after preprocessing:');
    const { preprocessImage } = require('../utils/ocr');
    const preprocessedPath = filePath + '.preprocessed.png';
    
    try {
      await preprocessImage(filePath);
      const result2 = await Tesseract.recognize(preprocessedPath, 'eng+hin');
      const rawText2 = result2.data.text;
      console.log(`✅ Raw text length: ${rawText2.length} chars`);
      console.log(`Preview: ${rawText2.substring(0, 200)}`);
      
      // Clean up
      const fs = require('fs');
      if (fs.existsSync(preprocessedPath)) {
        fs.unlinkSync(preprocessedPath);
      }
    } catch (err) {
      console.log(`⚠️ Preprocessing failed: ${err.message}`);
    }

    // Clean up uploaded file
    setTimeout(() => {
      if (filePath && require('fs').existsSync(filePath)) {
        require('fs').unlinkSync(filePath);
      }
    }, 1000);

    return res.json({
      filename: req.file.originalname,
      image_dimensions: `${metadata.width}x${metadata.height}`,
      image_format: metadata.format,
      tesseract_raw_text: rawText1,
      tesseract_text_length: rawText1.length,
      tesseract_confidence: result1.data.confidence,
    });
  } catch (error) {
    console.error('OCR diagnostic error:', error);
    return res.status(500).json({
      error: 'OCR_DIAGNOSTIC_FAILED',
      message: error.message,
    });
  }
}

/**
 * POST /v1/prescriptions/ocr-compare
 * Compare TrOCR vs Tesseract text extraction
 */
async function compareOCR(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'File is required',
      });
    }

    const filePath = req.file.path;
    const startTime = Date.now();

    console.log(`\n🔬 OCR COMPARISON TEST: ${req.file.originalname}`);
    console.log(`📁 File: ${filePath}`);

    // Extract with Tesseract
    console.log('\n1️⃣  Extracting with Tesseract...');
    const tesseractStart = Date.now();
    let tesseractText = '';
    try {
      tesseractText = await extractTextFromImage(filePath);
    } catch (err) {
      console.error('Tesseract error:', err.message);
      tesseractText = `ERROR: ${err.message}`;
    }
    const tesseractTime = Date.now() - tesseractStart;

    // Extract with TrOCR
    console.log('\n2️⃣  Extracting with TrOCR...');
    const trOcrStart = Date.now();
    let trOcrText = '';
    try {
      trOcrText = await extractTextWithTrOCR(filePath);
      if (!trOcrText) {
        trOcrText = 'TrOCR returned empty result';
      }
    } catch (err) {
      console.error('TrOCR error:', err.message);
      trOcrText = `ERROR: ${err.message}`;
    }
    const trOcrTime = Date.now() - trOcrStart;

    const totalTime = Date.now() - startTime;

    // Clean up file
    setTimeout(() => {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }, 1000);

    // Prepare response
    const response = {
      filename: req.file.originalname,
      timing: {
        tesseract_ms: tesseractTime,
        trocr_ms: trOcrTime,
        total_ms: totalTime,
      },
      comparison: {
        tesseract: {
          text_length: tesseractText.length,
          text_preview: tesseractText.substring(0, 200) + (tesseractText.length > 200 ? '...' : ''),
          full_text: tesseractText,
          success: !tesseractText.includes('ERROR'),
        },
        trocr: {
          text_length: trOcrText.length,
          text_preview: trOcrText.substring(0, 200) + (trOcrText.length > 200 ? '...' : ''),
          full_text: trOcrText,
          success: !trOcrText.includes('ERROR'),
        },
      },
    };

    console.log('\n✅ OCR Comparison Complete:');
    console.log(`   Tesseract: ${tesseractTime}ms, ${tesseractText.length} chars`);
    console.log(`   TrOCR: ${trOcrTime}ms, ${trOcrText.length} chars`);

    return res.json(response);
  } catch (error) {
    console.error('OCR comparison error:', error);
    return res.status(500).json({
      error: 'OCR_COMPARISON_FAILED',
      message: error.message,
    });
  }
}

/**
 * POST /v1/prescriptions/paddle-compare
 * Compare PaddleOCR vs Tesseract text extraction
 */
async function comparePaddleVsTesseract(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'File is required',
      });
    }

    const filePath = req.file.path;
    const startTime = Date.now();

    console.log(`\n🌊 PADDLE OCR COMPARISON TEST: ${req.file.originalname}`);
    console.log(`📁 File: ${filePath}`);

    // Extract with Tesseract
    console.log('\n1️⃣  Extracting with Tesseract...');
    const tesseractStart = Date.now();
    let tesseractText = '';
    let tesseractConf = 0;
    try {
      const Tesseract = require('tesseract.js');
      const result = await Tesseract.recognize(filePath, 'eng+hin');
      tesseractText = result.data.text;
      tesseractConf = result.data.confidence;
    } catch (err) {
      console.error('Tesseract error:', err.message);
      tesseractText = `ERROR: ${err.message}`;
    }
    const tesseractTime = Date.now() - tesseractStart;

    // Extract with PaddleOCR
    console.log('\n2️⃣  Extracting with PaddleOCR...');
    const paddleStart = Date.now();
    let paddleText = '';
    let paddleConf = 0;
    try {
      paddleText = await extractTextWithPaddleOCR(filePath);
      if (!paddleText) {
        paddleText = 'PaddleOCR returned empty result';
      }
    } catch (err) {
      console.error('PaddleOCR error:', err.message);
      paddleText = `ERROR: ${err.message}`;
    }
    const paddleTime = Date.now() - paddleStart;

    const totalTime = Date.now() - startTime;

    // Clean up file
    setTimeout(() => {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }, 1000);

    // Prepare response
    const response = {
      filename: req.file.originalname,
      timing: {
        tesseract_ms: tesseractTime,
        paddle_ms: paddleTime,
        total_ms: totalTime,
      },
      comparison: {
        tesseract: {
          text_length: tesseractText.length,
          text_preview: tesseractText.substring(0, 200) + (tesseractText.length > 200 ? '...' : ''),
          full_text: tesseractText,
          confidence: tesseractConf,
          success: !tesseractText.includes('ERROR'),
        },
        paddle: {
          text_length: paddleText.length,
          text_preview: paddleText.substring(0, 200) + (paddleText.length > 200 ? '...' : ''),
          full_text: paddleText,
          confidence: paddleConf,
          success: !paddleText.includes('ERROR'),
        },
      },
    };

    console.log('\n✅ PaddleOCR vs Tesseract Comparison Complete:');
    console.log(`   Tesseract: ${tesseractTime}ms, ${tesseractText.length} chars, conf: ${tesseractConf}`);
    console.log(`   PaddleOCR: ${paddleTime}ms, ${paddleText.length} chars, conf: ${paddleConf}`);

    return res.json(response);
  } catch (error) {
    console.error('PaddleOCR comparison error:', error);
    return res.status(500).json({
      error: 'OCR_COMPARISON_FAILED',
      message: error.message,
    });
  }
}

module.exports = {
  upload,
  digitizePrescription,
  compareOCR,
  diagnoseOCR,
  comparePaddleVsTesseract,
};
