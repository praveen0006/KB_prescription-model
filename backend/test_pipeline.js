/**
 * Comprehensive pipeline test — real images + PDF via live API on :3000
 * Tests Tesseract-only pipeline (no YOLO) with diverse prescription types
 */
const fs   = require('fs');
const path = require('path');
const http = require('http');

const TEST_DIR = 'C:/Users/Akula/Downloads/testing';

// Pick representative originals (skip _enhanced / _sr / _processed variants)
const PICK_FILES = [
  '105.jpg',       // Sir Ganga Ram handwritten (COVID notice + drugs)
  '63.jpg',        // Dr. Sachin Kumar (doctor title bug test)
  '108.jpg',       // Mixed format
  '11.jpg',        // Clean format
  '24.jpg',        // Another format
  '27.jpg',
  '66.jpg',
  '88.jpg',
  'WhatsApp Image 2026-05-23 at 11.57.36 AM.jpeg',   // Real WhatsApp photo
  'WhatsApp Image 2026-05-23 at 11.57.42 AM.jpeg',
  'WhatsApp Image 2026-05-23 at 11.57.43 AM.jpeg',
  'Prescription Medicine List Template.pdf',           // PDF test
];

// ── helpers ──────────────────────────────────────────────────────────────────
function postFile(filePath) {
  return new Promise((resolve, reject) => {
    const filename = path.basename(filePath);
    const ext = path.extname(filename).slice(1).toLowerCase();
    const mime = ext === 'pdf' ? 'application/pdf'
               : ext === 'jpeg' ? 'image/jpeg'
               : `image/${ext}`;
    const fileData = fs.readFileSync(filePath);
    const boundary = '----Boundary' + Math.random().toString(16).slice(2);
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`),
      fileData,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const req = http.request({
      hostname: 'localhost', port: 3000,
      path: '/v1/prescriptions/digitize', method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
        'x-dev-bypass': 'true',
        'Authorization': 'Bearer dev-token',
      },
    }, res => {
      let raw = '';
      res.on('data', d => raw += d);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function pollJob(jobId, maxWait = 120000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      http.get({
        hostname: 'localhost', port: 3000,
        path: `/v1/prescriptions/jobs/${jobId}`,
        headers: { 'x-dev-bypass': 'true', 'Authorization': 'Bearer dev-token' },
      }, res => {
        let raw = '';
        res.on('data', d => raw += d);
        res.on('end', () => {
          try {
            const j = JSON.parse(raw);
            const status = (j.status || j.job_status)?.toUpperCase();
            if (status === 'COMPLETED' || status === 'FAILED') return resolve(j);
            if (Date.now() - start > maxWait) return reject(new Error('Timeout: ' + jobId));
            setTimeout(check, 2000);
          } catch { setTimeout(check, 2000); }
        });
      }).on('error', reject);
    };
    check();
  });
}

// ── reporting ─────────────────────────────────────────────────────────────────
function printResult(label, result) {
  const meds = result.medications || [];
  const ok = f => f ? '✅' : '❌';
  console.log(`\n${'─'.repeat(62)}`);
  console.log(`📄 ${label}`);
  console.log(`   Patient  : ${ok(result.patient_name)} ${result.patient_name  || 'Not detected'}`);
  console.log(`   Doctor   : ${ok(result.doctor_name)}  ${result.doctor_name   || 'Not detected'}`);
  console.log(`   Hospital : ${ok(result.hospital_name)} ${result.hospital_name|| 'Not detected'}`);
  console.log(`   Date     : ${ok(result.date)} ${result.date            || 'Not detected'}`);
  console.log(`   Meds (${meds.length})  : ${meds.length > 0 ? '✅' : '❌'}`);
  meds.slice(0, 5).forEach(m => {
    const parts = [m.medicine_name];
    if (m.dosage)    parts.push(m.dosage);
    if (m.frequency) parts.push(m.frequency);
    console.log(`             • ${parts.join(' | ')}`);
  });
  if (meds.length > 5) console.log(`             ... +${meds.length - 5} more`);
  const conf = Math.round((result.confidence_score || 0) * 100);
  const lat  = result.processing_ms ? (result.processing_ms / 1000).toFixed(1) + 's' : '?';
  console.log(`   Conf/Lat : ${conf}% / ${lat}   Method: ${result.extraction_method || '?'}`);
  console.log(`   Review   : ${result.review_required ? '⚠️  Yes' : '✅ No'}`);
}

// ── main ─────────────────────────────────────────────────────────────────────
async function run() {
  const testFiles = PICK_FILES
    .map(f => path.join(TEST_DIR, f))
    .filter(f => fs.existsSync(f));

  console.log(`\n${'═'.repeat(62)}`);
  console.log(`🧪 PIPELINE TEST — ${testFiles.length} files (Tesseract OCR, No YOLO)`);
  console.log(`${'═'.repeat(62)}`);

  let passed = 0, warned = 0, failed = 0;

  for (const filePath of testFiles) {
    const label = path.basename(filePath);
    process.stdout.write(`\n⏳ Uploading ${label}...`);
    try {
      const upload = await postFile(filePath);
      // 200 or 202 both mean accepted
      if (![200, 201, 202].includes(upload.status)) {
        console.log(` ❌ Upload error HTTP ${upload.status}: ${JSON.stringify(upload.body).slice(0, 120)}`);
        failed++;
        continue;
      }
      const jobId = upload.body?.job_id || upload.body?.id;
      if (!jobId) {
        console.log(` ❌ No job_id. Response: ${JSON.stringify(upload.body).slice(0, 180)}`);
        failed++;
        continue;
      }
      process.stdout.write(` ${jobId} — polling...`);
      const result = await pollJob(jobId);
      printResult(label, result);

      const hasMeds = (result.medications || []).length > 0;
      const hasDoc  = !!result.doctor_name;
      if (hasMeds || hasDoc) passed++;
      else if (result.review_required) warned++;
      else failed++;
    } catch (err) {
      console.log(` ❌ ${err.message}`);
      failed++;
    }
  }

  const total = testFiles.length;
  console.log(`\n${'═'.repeat(62)}`);
  console.log(`📊 RESULTS: ${passed}/${total} extracted  |  ${warned} review needed  |  ${failed} failed`);
  console.log(`${'═'.repeat(62)}\n`);
}

run().catch(err => { console.error('Fatal:', err.message); process.exit(1); });
