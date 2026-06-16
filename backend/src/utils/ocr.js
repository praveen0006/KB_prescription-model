const Tesseract = require('tesseract.js');
const pdfParse = require('pdf-parse');
const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
let sharp;
try { sharp = require('sharp'); } catch (e) { sharp = null; }
const { enhanceCompressedImage } = require('./imageEnhancement');

// ─── Worker Pool ──────────────────────────────────────────────────────────────
// We keep N persistent Tesseract workers alive and round-robin work across them.
// This avoids the 5-10 s init cost on every call AND allows genuine parallelism.
//
// NOTE: tesseract.js v5 changed createWorker() to return a Promise.
// Always await it — never call .load() on the Promise object itself.

const POOL_SIZE = Number(process.env.TESSERACT_POOL_SIZE || 4);
const TESS_LANGS = process.env.TESSERACT_LANGS || 'eng+hin';
// ⚠️  Whitelist intentionally EMPTY — a whitelist strips valid drug/dosage chars
// and Hindi characters, causing blank output on real prescriptions.
const CHAR_WHITELIST = '';
const PREPROCESS_WITH_SHARP = (process.env.PREPROCESS_WITH_SHARP === 'true') && !!sharp;

const _pool = [];    // array of { worker, busy }
let _poolReady = false;
let _poolUsable = true;

function getTesseractBinary() {
  return process.env.TESSERACT_BINARY
    || 'C:\\Program Files\\Tesseract-OCR\\tesseract.exe';
}

function cropRegionToTempFile(imagePath, rect) {
  if (!sharp) return null;
  const tmpPath = path.join(os.tmpdir(), `ocr_crop_${Date.now()}_${Math.random().toString(16).slice(2)}.png`);
  return sharp(imagePath)
    .extract(rect)
    .png()
    .toFile(tmpPath)
    .then(() => tmpPath);
}

function runTesseractCli(imagePath, psm = 6) {
  const binary = getTesseractBinary();
  const args = [imagePath, 'stdout', '-l', TESS_LANGS, '--psm', String(psm)];

  return new Promise((resolve, reject) => {
    const proc = spawn(binary, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', d => { stdout += d.toString(); });
    proc.stderr.on('data', d => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', code => {
      if (code !== 0) {
        return reject(new Error(`tesseract CLI exited with code ${code}. stderr: ${stderr}`));
      }
      resolve({
        text: stdout.trim(),
        confidence: 0,
        charCount: stdout.trim().length,
        provider: 'tesseract-cli',
      });
    });
  });
}

// English-only Tesseract CLI pass (PSM 3 auto-layout, no Hindi).
// Finds drug names that eng+hin training data misses due to script interference.
function runTesseractEngOnly(imagePath) {
  const binary = getTesseractBinary();
  const args = [imagePath, 'stdout', '-l', 'eng', '--psm', '3'];
  return new Promise((resolve, reject) => {
    const proc = spawn(binary, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', d => { stdout += d.toString(); });
    proc.stderr.on('data', d => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      // Non-zero exit usually means missing language data — degrade gracefully
      resolve({
        text: stdout.trim(),
        confidence: 0,
        charCount: stdout.trim().length,
        provider: 'tesseract-cli-eng',
      });
    });
  });
}

async function initPool() {
  if (_poolReady) return;
  console.log(`🔧 Initialising Tesseract worker pool (${POOL_SIZE} workers) with langs=${TESS_LANGS}...`);
  const t0 = Date.now();

  await Promise.all(
    Array.from({ length: POOL_SIZE }, async (_, i) => {
      // ✅ FIX: tesseract.js v5 createWorker() returns a Promise — must be awaited.
      // Older code called .load() on the Promise object (not the worker), causing
      // silent pool failure and falling back to the slow Tesseract CLI.
      let w;
      try {
        // v5 API: createWorker(lang) → Promise<Worker>
        w = await Tesseract.createWorker(TESS_LANGS);
      } catch (initErr) {
        // v4 fallback: createWorker() → Worker (sync), then manually load
        w = Tesseract.createWorker();
        if (w && typeof w.load === 'function') {
          await w.load();
          await w.loadLanguage(TESS_LANGS);
          await w.initialize(TESS_LANGS);
        } else {
          throw new Error(`Cannot initialize Tesseract worker: ${initErr.message}`);
        }
      }

      // Set optimal parameters for prescription OCR
      await w.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.AUTO,  // PSM 3: auto layout detection
        tessedit_char_whitelist: CHAR_WHITELIST,     // empty = no restriction
        preserve_interword_spaces: '1',
      });
      _pool.push({ worker: w, busy: false, id: i });
    })
  );

  _poolReady = true;
  console.log(`✅ Worker pool ready in ${Date.now() - t0}ms`);
}

// If pool initialization fails, we will fall back to single-process usage via Tesseract.recognize

// Returns a free worker, waiting briefly if all are busy
async function acquireWorker() {
  if (!_poolReady) await initPool();
  // If pool was disabled during init, return a pseudo-worker that uses Tesseract.recognize
  if (!_poolUsable || _pool.length === 0) {
    return {
      worker: {
        setParameters: async () => {},
        recognize: async (img, opts) => {
          if (opts && opts.rectangle) {
            const tempFile = await cropRegionToTempFile(img, opts.rectangle);
            try {
              return await runTesseractCli(tempFile || img, 6);
            } finally {
              if (tempFile) {
                try { fs.unlinkSync(tempFile); } catch (e) {}
              }
            }
          }
          return runTesseractCli(img, 6);
        }
      },
      busy: true,
      id: 'single-process'
    };
  }

  const MAX_WAIT_MS = 30000;
  const POLL_MS = 20;
  const deadline = Date.now() + MAX_WAIT_MS;

  while (Date.now() < deadline) {
    const entry = _pool.find(e => !e.busy);
    if (entry) {
      entry.busy = true;
      return entry;
    }
    await new Promise(r => setTimeout(r, POLL_MS));
  }
  throw new Error('No free Tesseract worker available within timeout');
}

function releaseWorker(entry) {
  entry.busy = false;
}

// Pre-warm pool immediately on module load. If init fails, mark pool unusable so we fallback.
initPool().catch(err => {
  console.warn('⚠️ Worker pool init warning:', err.message);
  _poolUsable = false;
  _poolReady = true; // mark ready to avoid retry loops; acquireWorker will provide single-process fallback
});

// ─── EasyOCR (Python subprocess) ─────────────────────────────────────────────
async function runEasyOCROnImage(imagePath) {
  const pythonCmd = process.env.EASYOCR_PYTHON_CMD || (process.platform === 'win32' ? 'python' : 'python3');
  const easyOcrPy = path.join(__dirname, '../../easyocr_extractor.py');
  const maxRetries = Number(process.env.EASYOCR_MAX_RETRIES || 2);
  const timeoutMs = Number(process.env.EASYOCR_TIMEOUT_MS || 300000); // default 5 minutes for cold-start
  const languages = process.env.EASYOCR_LANGUAGES || 'en,hi';

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    // eslint-disable-next-line no-await-in-loop
    try {
      return await new Promise((resolve, reject) => {
        const proc = spawn(pythonCmd, [easyOcrPy, imagePath, languages]);

        let stdout = '';
        let stderr = '';

        const timeoutHandle = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch (e) {}
          reject(new Error(`EasyOCR timeout after ${timeoutMs}ms (attempt ${attempt})`));
        }, timeoutMs);

        proc.stdout.on('data', d => { stdout += d.toString(); });
        proc.stderr.on('data', d => { stderr += d.toString(); });

        proc.on('error', (err) => {
          clearTimeout(timeoutHandle);
          reject(err);
        });

        proc.on('close', (code) => {
          clearTimeout(timeoutHandle);
          if (code !== 0) {
            return reject(new Error(`EasyOCR exited with code ${code}. stderr: ${stderr}`));
          }
          try {
            const parsed = JSON.parse(stdout.trim());
            if (parsed.error) return reject(new Error(`${parsed.error}: ${parsed.message}`));
            resolve({
              text: parsed.extracted_text || '',
              confidence: parsed.confidence_score || 0,
              charCount: (parsed.extracted_text || '').length,
              provider: 'easyocr',
            });
          } catch (e) {
            reject(new Error(`Failed to parse EasyOCR output: ${e.message}. stderr: ${stderr}`));
          }
        });
      });
    } catch (err) {
      // If the error looks like a model-download / cold-start issue, retry with backoff
      const msg = (err && err.message) ? err.message.toLowerCase() : '';
      const looksLikeDownload = /download|downloading|recognition model|fetching|initializing/i.test(msg);
      if (attempt <= maxRetries && looksLikeDownload) {
        const backoff = 1000 * (attempt * 2);
        console.warn(`⚠️ EasyOCR cold-start detected; retrying in ${backoff}ms (attempt ${attempt}/${maxRetries})`);
        // eslint-disable-next-line no-await-in-loop
        await new Promise(r => setTimeout(r, backoff));
        continue;
      }
      // Non-retriable or out of attempts
      throw err;
    }
  }
  throw new Error('EasyOCR failed after retries');
}

async function runDonutOnImage(imagePath) {
  throw new Error('Donut support removed');
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Full-page OCR using a pool worker.
 */
async function extractTextFromImageDetailed(imagePath, localOcrEngine = null, opts = {}) {
  const engine = localOcrEngine || process.env.LOCAL_OCR_ENGINE || 'tesseract';
  const skipEnhancement = !!opts.noEnhance; // pass true if image is already preprocessed

  // Helper: run Tesseract on a given path and return structured result
  async function runOCR(imgPath) {
    if (!_poolUsable) {
      return runTesseractCli(imgPath, 6);
    }
    const entry = await acquireWorker();
    try {
      await entry.worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.AUTO });
      const result = await entry.worker.recognize(imgPath);
      return {
        text:      result.data.text,
        confidence: result.data.confidence ?? 0,
        charCount: result.data.text?.length ?? 0,
        provider:  'tesseract',
      };
    } finally {
      releaseWorker(entry);
    }
  }

  // Quality score: use only printable Latin/ASCII characters.
  // Deliberately excludes Devanagari, garbage OCR noise, and control characters
  // so that a clean short English result beats a long garbled Hindi result.
  function qualityScore(res) {
    if (!res || !res.text) return 0;
    const conf = Number.isFinite(res.confidence) ? res.confidence : 0;
    // Count only readable Latin characters (letters, digits, punctuation — ASCII 32-126)
    const latinChars = (res.text.match(/[A-Za-z0-9\s.,\-:;'"()\/!?@#$%&+]/g) || []).length;
    return (conf * 10) + Math.min(latinChars, 1000);
  }

  // If noEnhance is set, just run OCR directly (called from Stage 3 with already-preprocessed path)
  if (skipEnhancement) {
    const result = await runOCR(imagePath);
    console.log(`✅ Direct OCR (no re-enhance): conf=${result.confidence?.toFixed(0)}, chars=${result.charCount}`);
    return result;
  }

  // 1. Run OCR on the ORIGINAL image first (baseline)
  let originalResult = null;
  try {
    originalResult = await runOCR(imagePath);
  } catch (err) {
    console.warn('⚠️ Original OCR failed:', err.message);
  }

  // 2. Enhance the image and run OCR on the enhanced version
  let enhancedResult = null;
  let enhancedPath = null;
  try {
    console.log(`✨ Enhancing image for local OCR (${engine})...`);
    enhancedPath = await enhanceCompressedImage(imagePath, { superResolution: true });
    if (enhancedPath && enhancedPath !== imagePath) {
      if (engine === 'easyocr') {
        try {
          console.log('🐍 Running EasyOCR on:', path.basename(enhancedPath));
          enhancedResult = await runEasyOCROnImage(enhancedPath);
        } catch (err) {
          console.warn('⚠️ EasyOCR failed, falling back to Tesseract:', err.message);
          enhancedResult = await runOCR(enhancedPath);
        }
      } else {
        enhancedResult = await runOCR(enhancedPath);
      }
    }
  } catch (err) {
    console.warn('⚠️ Advanced enhancement failed, using original image:', err.message);
  }

  // 3. Pick the better result based on Latin-character quality score
  const origScore = qualityScore(originalResult);
  const enhScore  = qualityScore(enhancedResult);

  let best;
  if (enhancedResult && enhScore > origScore) {
    console.log(`✅ Enhanced image wins (score ${enhScore.toFixed(0)} vs raw ${origScore.toFixed(0)})`);
    best = enhancedResult;
  } else if (originalResult) {
    console.log(`✅ Original image wins (score ${origScore.toFixed(0)} vs enhanced ${enhScore.toFixed(0)})`);
    best = originalResult;
  } else if (enhancedResult) {
    best = enhancedResult;
  } else {
    throw new Error('Failed to extract text from image — both original and enhanced OCR failed');
  }

  return {
    ...best,
    // Always expose both raw texts so callers can mine medications from both
    originalText: originalResult?.text || null,
    enhancedText: enhancedResult?.text || null,
    // English-only CLI pass: finds drug names that eng+hin workers miss
    englishOnlyText: await (async () => {
      try { return (await runTesseractEngOnly(imagePath)).text || null; } catch { return null; }
    })(),
  };
}


async function extractTextFromImage(imagePath, localOcrEngine = null) {
  const res = await extractTextFromImageDetailed(imagePath, localOcrEngine);
  return res.text;
}

async function extractTextFromPdf(pdfPath) {
  try {
    const fileBuffer = fs.readFileSync(pdfPath);
    const pdfData = await pdfParse(fileBuffer);
    return pdfData.text;
  } catch (error) {
    console.error('PDF Parse Error:', error);
    throw new Error('Failed to extract text from PDF');
  }
}

async function validateImageQuality() {
  return { valid: true, quality: { overallScore: 85 } };
}

async function preprocessImage(imagePath) {
  if (!sharp) return imagePath;
  const outputPath = imagePath + '.preprocessed.png';
  try {
    const enhanced = await enhanceCompressedImage(imagePath, { superResolution: true });
    if (enhanced && enhanced !== imagePath && fs.existsSync(enhanced)) {
      fs.copyFileSync(enhanced, outputPath);
      try { fs.unlinkSync(enhanced); } catch (e) {}
    } else {
      await sharp(imagePath).png().toFile(outputPath);
    }
  } catch (err) {
    console.error('Error preprocessing image:', err);
    try { fs.copyFileSync(imagePath, outputPath); } catch (e) {}
  }
  return outputPath;
}

/**
 * Detect image orientation from EXIF metadata.
 */
async function detectExifOrientation(imagePath) {
  if (!sharp) return 1;
  try {
    const metadata = await sharp(imagePath).metadata();
    return metadata.orientation || 1;
  } catch (err) {
    console.error('Error detecting EXIF orientation:', err);
    return 1;
  }
}

/**
 * Auto-correct image orientation using sharp.
 */
async function autoCorrectOrientation(imagePath) {
  if (!sharp) return imagePath;
  try {
    const metadata = await sharp(imagePath).metadata();
    if (metadata.orientation && metadata.orientation !== 1) {
      const ext = path.extname(imagePath);
      const outputPath = imagePath.replace(new RegExp(`\\${ext}$`), `_corrected${ext}`);
      await sharp(imagePath).rotate().toFile(outputPath);
      console.log(`Auto-corrected orientation saved: ${outputPath}`);
      return outputPath;
    }
  } catch (err) {
    console.error('Error auto-correcting orientation:', err);
  }
  return imagePath;
}

/**
 * Detect large skew in the image (Stub).
 */
async function detectLargeSkew(imagePath) {
  return 0; // Stub: no skew detected
}

// ─── Other OCR Engine Stubs ──────────────────────────────────────────────────

async function extractTextWithTrOCR(imagePath) {
  throw new Error('TrOCR engine is not configured locally.');
}

async function extractTextWithPaddleOCR(imagePath) {
  throw new Error('PaddleOCR engine is not configured locally.');
}

module.exports = {
  extractTextFromImage,
  extractTextFromImageDetailed,
  extractTextFromPdf,
  validateImageQuality,
  preprocessImage,
  detectExifOrientation,
  autoCorrectOrientation,
  detectLargeSkew,
  extractTextWithTrOCR,
  extractTextWithPaddleOCR,
};
