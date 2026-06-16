const { getPrescriptionJob, saveCorrections } = require('../models/PrescriptionJob');

/**
 * GET /v1/prescriptions/jobs/:jobId
 * Get prescription job status and result
 */
async function getJobStatus(req, res) {
  try {
    const { jobId } = req.params;

    const job = await getPrescriptionJob(jobId);

    if (!job) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Job not found',
      });
    }

    const response = {
      job_id: job.job_id,
      status: job.status,
    };

    // Add data if completed or failed
    if (job.status === 'completed') {
      response.patient_name = job.patient_name;
      response.doctor_name = job.doctor_name;
      response.hospital_name = job.hospital_name;
      response.date = job.date;
      response.medications = job.medications || [];
      response.notes = job.notes;
      response.confidence_score = job.confidence_score;
      response.ocr_confidence_score = job.ocr_confidence_score;
      response.ocr_char_count = job.ocr_char_count;
      response.ocr_stage = job.ocr_stage;
      response.ocr_method = job.ocr_method;
      response.ocr_patient_name = job.ocr_patient_name;
      response.ocr_doctor_name = job.ocr_doctor_name;
      response.ocr_hospital_name = job.ocr_hospital_name;
      response.ocr_date = job.ocr_date;
      response.ocr_medications = job.ocr_medications || [];
      response.ocr_notes = job.ocr_notes;
      response.ocr_review_required = job.ocr_review_required;
      response.ocr_structured_confidence = job.ocr_structured_confidence;
      response.review_required = job.review_required;
      response.llm_provider_used = job.llm_provider_used;
      response.ocr_engine_used = job.ocr_engine_used;
      response.processing_ms = job.processing_ms;
      response.corrections = job.corrections || [];
    } else if (job.status === 'failed') {
      response.error_message = job.error_message;
    }

    res.json(response);
  } catch (error) {
    console.error('Get job status error:', error);
    res.status(500).json({
      error: 'SERVER_ERROR',
      message: 'Failed to fetch job status',
    });
  }
}

/**
 * PATCH /v1/prescriptions/jobs/:jobId/corrections
 * Save user corrections to prescription data
 */
async function saveJobCorrections(req, res) {
  try {
    const { jobId } = req.params;
    const { corrections } = req.body;

    if (!corrections || !Array.isArray(corrections)) {
      return res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'Corrections must be an array',
      });
    }

    // Validate correction structure
    for (const correction of corrections) {
      if (!correction.field_name || !correction.corrected_value) {
        return res.status(400).json({
          error: 'INVALID_CORRECTION',
          message: 'Each correction must have field_name and corrected_value',
        });
      }
    }

    // Save corrections
    await saveCorrections(jobId, corrections);

    res.json({
      success: true,
      message: 'Corrections saved',
      job_id: jobId,
    });
  } catch (error) {
    console.error('Save corrections error:', error);
    res.status(500).json({
      error: 'SERVER_ERROR',
      message: 'Failed to save corrections',
    });
  }
}

module.exports = {
  getJobStatus,
  saveJobCorrections,
};
