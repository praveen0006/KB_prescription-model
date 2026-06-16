const express = require('express');
const router = express.Router();
const { getJobStatus, saveJobCorrections } = require('../controllers/jobController');

/**
 * GET /v1/prescriptions/jobs/:jobId
 * Get job status and result
 */
router.get('/:jobId', getJobStatus);

/**
 * PATCH /v1/prescriptions/jobs/:jobId/corrections
 * Save user corrections
 */
router.patch('/:jobId/corrections', saveJobCorrections);

module.exports = router;
