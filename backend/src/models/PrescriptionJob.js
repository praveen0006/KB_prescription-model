let db = null;
const { saveDB } = require('../config/database');

/**
 * Set database instance
 */
function setDB(database) {
  db = database;
}

/**
 * Get database instance
 */
function getDB() {
  return db;
}

/**
 * Create prescription job in database
 */
function createPrescriptionJob(jobId, userId, fileName, status = 'queued') {
  try {
    const job = {
      id: db.prescription_jobs.length + 1,
      job_id: jobId,
      user_id: userId,
      file_name: fileName,
      status,
      patient_name: null,
      doctor_name: null,
      hospital_name: null,
      date: null,
      medications: [],
      notes: null,
      confidence_score: null,
      ocr_confidence_score: null,
      ocr_char_count: null,
      ocr_stage: null,
      ocr_method: null,
      ocr_patient_name: null,
      ocr_doctor_name: null,
      ocr_hospital_name: null,
      ocr_date: null,
      ocr_medications: [],
      ocr_notes: null,
      ocr_review_required: false,
      ocr_structured_confidence: null,
      review_required: false,
      llm_provider_used: null,
      ocr_engine_used: null,
      processing_ms: null,
      error_message: null,
      corrections: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    db.prescription_jobs.push(job);
    saveDB();
    return { acknowledged: true };
  } catch (error) {
    throw error;
  }
}

/**
 * Get prescription job by ID
 */
function getPrescriptionJob(jobId) {
  try {
    return db.prescription_jobs.find(job => job.job_id === jobId) || null;
  } catch (error) {
    throw error;
  }
}

/**
 * Update prescription job status and extracted data
 */
function updatePrescriptionJob(jobId, data) {
  try {
    const job = db.prescription_jobs.find(j => j.job_id === jobId);
    if (!job) return { acknowledged: true, modifiedCount: 0 };

    Object.assign(job, data, { updated_at: new Date().toISOString() });
    saveDB();
    return { acknowledged: true, modifiedCount: 1 };
  } catch (error) {
    throw error;
  }
}

/**
 * Save user corrections
 */
function saveCorrections(jobId, corrections) {
  try {
    const job = db.prescription_jobs.find(j => j.job_id === jobId);
    if (!job) return { acknowledged: true, modifiedCount: 0 };

    job.corrections = corrections;
    job.updated_at = new Date().toISOString();
    saveDB();
    return { acknowledged: true, modifiedCount: 1 };
  } catch (error) {
    throw error;
  }
}

module.exports = {
  setDB,
  getDB,
  createPrescriptionJob,
  getPrescriptionJob,
  updatePrescriptionJob,
  saveCorrections,
};
