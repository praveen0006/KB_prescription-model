const express = require('express');
const router = express.Router();
const { digitizePrescription, compareOCR, diagnoseOCR, comparePaddleVsTesseract, upload } = require('../controllers/prescriptionController');

/**
 * POST /v1/prescriptions/digitize
 * Upload prescription file for digitization
 */
router.post('/digitize', upload.single('file'), digitizePrescription);

/**
 * POST /v1/prescriptions/ocr-compare
 * Compare TrOCR vs Tesseract text extraction
 */
router.post('/ocr-compare', upload.single('file'), compareOCR);

/**
 * POST /v1/prescriptions/ocr-diagnose
 * Diagnose what Tesseract is actually extracting (raw output)
 */
router.post('/ocr-diagnose', upload.single('file'), diagnoseOCR);

/**
 * POST /v1/prescriptions/paddle-compare
 * Compare PaddleOCR vs Tesseract text extraction
 */
router.post('/paddle-compare', upload.single('file'), comparePaddleVsTesseract);

module.exports = router;
