/**
 * Advanced Image Enhancement for Compressed/Low-Quality Prescriptions
 * Applies specialized filters for WhatsApp/heavily-compressed images
 */

const sharp = require('sharp');
const fs = require('fs');

/**
 * Enhance compressed image for better OCR
 * - Reduces JPEG artifacts
 * - Increases sharpness
 * - Optimizes contrast
 * - Denoises intelligently
 */
async function enhanceCompressedImage(imagePath, options = {}) {
  // options: { superResolution: boolean, deblock: 'none'|'normal'|'strong', upscale: 2|4 }
  const superResolution = !!options.superResolution;
  const deblock = options.deblock || 'strong';
  const targetScale = options.upscale || (superResolution ? 4 : 2);
  const maxDimension = options.maxDimension || 4000;

  try {
    const outputPath = imagePath.replace(/\.([^.]+)$/, `_enhanced${superResolution ? '_sr' : ''}.$1`);

    console.log('\n🔧 ENHANCED PREPROCESSING FOR COMPRESSED IMAGES (tuned)');
    console.log('═'.repeat(80));

    let image = sharp(imagePath);
    const metadata = await image.metadata();

    console.log(`📊 Input: ${metadata.width}x${metadata.height}, ${metadata.format}`);
    console.log('🔄 Applying tuned enhancement pipeline...\n');

    // High-res images (≥1500px) are already clear scans/photos — skip aggressive deblocking
    const isHighRes = (metadata.width >= 1500 || metadata.height >= 1500);
    if (isHighRes) {
      console.log('ℹ️  High-res image detected — using lighter deblock pass (no strong median filter).');
    }

    // 1) Median pass: strong for compressed images, light for high-res
    console.log('1️⃣  Median filtering (deblocking)...');
    image = image.median(isHighRes ? 1 : (deblock === 'strong' ? 5 : 3));

    // 2) Deblocking convolution — only for compressed/low-res images
    if (deblock === 'strong' && !isHighRes) {
      console.log('2️⃣  Deblocking convolution pass...');
      const kernel = {
        width: 3,
        height: 3,
        kernel: [1/9,1/9,1/9,1/9,1/9,1/9,1/9,1/9,1/9]
      };
      image = image.convolve(kernel);
    } else if (isHighRes) {
      console.log('2️⃣  Skipping deblock convolution (high-res image).');
    }

    // 3) Contrast normalization
    console.log('3️⃣  Contrast normalization and gamma adjustment...');
    image = image.normalize().gamma(1.0);

    // 4) Adaptive unsharp: apply moderate sharpen, then a stronger pass after upscaling
    console.log('4️⃣  Pre-upscale sharpening...');
    image = image.sharpen({ sigma: 1.0, flat: 1.0, jagged: 2.0 });

    // 5) Upscale (super-resolution approximation using Lanczos)
    const requestedWidth = Math.round(metadata.width * targetScale);
    const requestedHeight = Math.round(metadata.height * targetScale);
    const maxSourceDimension = Math.max(metadata.width || 0, metadata.height || 0);
    const capScale = maxSourceDimension > 0 ? maxDimension / maxSourceDimension : targetScale;
    const effectiveScale = Math.min(targetScale, capScale);
    const newWidth = Math.max(1, Math.round(metadata.width * effectiveScale));
    const newHeight = Math.max(1, Math.round(metadata.height * effectiveScale));

    if (effectiveScale < targetScale) {
      console.log(`5️⃣  Requested ${targetScale}x would exceed ${maxDimension}px max dimension; capping to ${effectiveScale.toFixed(2)}x`);
    }
    console.log(`5️⃣  Resizing: ${metadata.width}x${metadata.height} → ${newWidth}x${newHeight} (requested ${requestedWidth}x${requestedHeight})`);
    image = image.resize(newWidth, newHeight, { kernel: 'lanczos3' });

    // 6) Post-upscale denoising via median + sharpen
    console.log('6️⃣  Post-upscale denoise and sharpen (super-res aware)...');
    image = image.median(1).sharpen({ sigma: superResolution ? 2.5 : 1.8, flat: 1.5, jagged: 2 });

    // 7) Final contrast stretch and slight unsharp mask emulation
    console.log('7️⃣  Final contrast & micro-sharpen...');
    image = image.normalize().linear(1.05, -5).sharpen({ sigma: 0.8, flat: 0.5, jagged: 1 });

    // Save enhanced image
    await image.toFile(outputPath);
    console.log(`\n✅ Enhanced image saved: ${outputPath}`);

    // Run OpenCV Adaptive Binarization via Python
    // ⚠️  Skip for high-res images: blockSize=15 on a 3000-4000px image is too aggressive
    // and destroys fine handwritten/printed text. Only binarize compressed/low-res images.
    if (!isHighRes) {
      try {
        const { spawnSync } = require('child_process');
        const pythonCmd = process.env.EASYOCR_PYTHON_CMD || (process.platform === 'win32' ? 'python' : 'python3');
        const enhancerScript = require('path').join(__dirname, 'opencv_enhancer.py');

        console.log('🐍 Spawning OpenCV Python binarization...');
        const proc = spawnSync(pythonCmd, [enhancerScript, outputPath, outputPath], { windowsHide: true });

        if (proc.status === 0 && proc.stdout.toString().trim().includes('Success')) {
          console.log('✅ OpenCV adaptive thresholding applied successfully.');
        } else {
          console.warn('⚠️ OpenCV Python process failed:', proc.stderr?.toString() || proc.stdout?.toString());
        }
      } catch (err) {
        console.warn('⚠️ Failed to apply OpenCV post-binarization:', err.message);
      }
    } else {
      console.log('⏭️  Skipping OpenCV binarization (high-res image — no JPEG artifacts to fix).');
    }

    console.log('═'.repeat(80) + '\n');

    return outputPath;
  } catch (error) {
    console.error('Enhancement error:', error);
    return imagePath;
  }
}

/**
 * Test enhancement on sample images
 */
async function testEnhancement() {
  const testDir = 'C:\\Users\\Akula\\Downloads\\testing';
  
  // Get a few test images
  const files = fs.readdirSync(testDir)
    .filter(f => f.match(/WhatsApp.*\.jpeg$/))
    .map(f => require('path').join(testDir, f))
    .slice(0, 3);

  console.log('\n' + '═'.repeat(80));
  console.log('🔬 TESTING IMAGE ENHANCEMENT');
  console.log('═'.repeat(80));

  for (const file of files) {
    console.log(`\n📁 ${require('path').basename(file)}`);
    await enhanceCompressedImage(file);
  }
}

module.exports = {
  enhanceCompressedImage,
};

// Run test if called directly
if (require.main === module) {
  testEnhancement().catch(console.error);
}
