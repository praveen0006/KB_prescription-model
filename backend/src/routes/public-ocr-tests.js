/**
 * Public OCR testing routes (no authentication required)
 * Used for development/testing of OCR engines
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only images and PDFs allowed.'));
    }
  },
});

const { extractTextFromImage, extractTextWithTrOCR, extractTextWithPaddleOCR } = require('../utils/ocr');
const Tesseract = require('tesseract.js');
const sharp = require('sharp');

/**
 * POST /ocr-tests/paddle-compare
 * Compare PaddleOCR vs Tesseract text extraction (PUBLIC - no auth required)
 */
router.post('/paddle-compare', upload.single('file'), async (req, res) => {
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
});

/**
 * POST /ocr-tests/ocr-compare
 * Compare TrOCR vs Tesseract text extraction (PUBLIC - no auth required)
 */
router.post('/ocr-compare', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'File is required',
      });
    }

    const filePath = req.file.path;
    const startTime = Date.now();

    console.log(`\n🔄 OCR COMPARISON TEST: ${req.file.originalname}`);

    // Extract with Tesseract
    console.log('1️⃣  Extracting with Tesseract...');
    const tesseractStart = Date.now();
    let tesseractText = '';
    try {
      const result = await Tesseract.recognize(filePath, 'eng+hin');
      tesseractText = result.data.text;
    } catch (err) {
      console.error('Tesseract error:', err.message);
      tesseractText = `ERROR: ${err.message}`;
    }
    const tesseractTime = Date.now() - tesseractStart;

    // Extract with TrOCR
    console.log('2️⃣  Extracting with TrOCR...');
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
});

/**
 * POST /ocr-tests/ocr-diagnose
 * Diagnose what Tesseract is actually extracting (PUBLIC - no auth required)
 */
router.post('/ocr-diagnose', upload.single('file'), async (req, res) => {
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
    const metadata = await sharp(filePath).metadata();
    console.log(`📊 Image metadata: ${metadata.width}x${metadata.height}, ${metadata.format}`);

    // Extract raw Tesseract text
    console.log('\n1️⃣  Raw Tesseract Extraction (original image):');
    const result1 = await Tesseract.recognize(filePath, 'eng+hin');
    const rawText1 = result1.data.text;
    const confidence1 = result1.data.confidence;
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
      if (fs.existsSync(preprocessedPath)) {
        fs.unlinkSync(preprocessedPath);
      }
    } catch (err) {
      console.log(`⚠️ Preprocessing failed: ${err.message}`);
    }

    // Clean up uploaded file
    setTimeout(() => {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }, 1000);

    return res.json({
      filename: req.file.originalname,
      image_dimensions: `${metadata.width}x${metadata.height}`,
      image_format: metadata.format,
      raw_text_length: rawText1.length,
      confidence: confidence1,
      raw_text: rawText1,
    });
  } catch (error) {
    console.error('OCR diagnostic error:', error);
    return res.status(500).json({
      error: 'OCR_DIAGNOSTIC_FAILED',
      message: error.message,
    });
  }
});

/**
 * POST /ocr-tests/orientation-test
 * Test image orientation handling (landscape, tilted, etc)
 */
router.post('/orientation-test', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'File is required',
      });
    }

    const filePath = req.file.path;
    console.log(`\n🔍 ORIENTATION TEST: ${req.file.originalname}`);
    console.log(`📁 File: ${filePath}`);

    // Get original metadata
    const originalMetadata = await sharp(filePath).metadata();
    console.log(`📊 Original metadata: ${originalMetadata.width}x${originalMetadata.height}, ${originalMetadata.format}, orientation=${originalMetadata.orientation || 'N/A'}`);

    // Get EXIF orientation
    const { detectExifOrientation, autoCorrectOrientation, detectLargeSkew } = require('../utils/ocr');
    const exifOrientation = await detectExifOrientation(filePath);
    
    // Extract text from original
    console.log('\n1️⃣  Extracting from ORIGINAL image:');
    const result1 = await Tesseract.recognize(filePath, 'eng+hin');
    const rawText1 = result1.data.text;
    const confidence1 = result1.data.confidence;
    console.log(`   ✅ Extracted: ${rawText1.length} chars, confidence: ${confidence1}%`);

    // Auto-correct orientation
    console.log('\n2️⃣  Auto-correcting orientation:');
    const correctedPath = await autoCorrectOrientation(filePath);
    
    // Extract text from corrected image
    console.log('\n3️⃣  Extracting from CORRECTED image:');
    let result2Text = rawText1;
    let result2Confidence = confidence1;
    
    if (correctedPath !== filePath) {
      const result2 = await Tesseract.recognize(correctedPath, 'eng+hin');
      result2Text = result2.data.text;
      result2Confidence = result2.data.confidence;
      console.log(`   ✅ Extracted: ${result2Text.length} chars, confidence: ${result2Confidence}%`);
      
      // Clean up corrected file
      if (fs.existsSync(correctedPath)) {
        fs.unlinkSync(correctedPath);
      }
    } else {
      console.log('   ℹ️  No correction needed (orientation already correct)');
    }

    // Clean up uploaded file
    setTimeout(() => {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }, 1000);

    // Return results
    return res.json({
      filename: req.file.originalname,
      original: {
        dimensions: `${originalMetadata.width}x${originalMetadata.height}`,
        format: originalMetadata.format,
        exif_orientation: exifOrientation || 'none',
        text_length: rawText1.length,
        confidence: confidence1,
        text_preview: rawText1.substring(0, 150),
      },
      corrected: {
        dimensions: `${originalMetadata.width}x${originalMetadata.height}`,
        text_length: result2Text.length,
        confidence: result2Confidence,
        text_preview: result2Text.substring(0, 150),
        improvement: result2Text.length > rawText1.length ? 'YES' : 'NO',
      },
      improvement_metrics: {
        char_delta: result2Text.length - rawText1.length,
        confidence_delta: result2Confidence - confidence1,
      }
    });
  } catch (error) {
    console.error('Orientation test error:', error);
    return res.status(500).json({
      error: 'ORIENTATION_TEST_FAILED',
      message: error.message,
    });
  }
});

module.exports = router;
