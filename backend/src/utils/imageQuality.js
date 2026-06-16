/**
 * Image Quality Assessment & Guidance System
 * Evaluates prescription image quality and provides improvement recommendations
 */

const sharp = require('sharp');
const fs = require('fs');

/**
 * Comprehensive quality assessment for prescription images
 */
async function assessImageQuality(imagePath) {
  try {
    const stat = fs.statSync(imagePath);
    const fileSizeMB = stat.size / 1024 / 1024;

    // Get image metadata
    const image = sharp(imagePath);
    const metadata = await image.metadata();
    
    // Get pixel data for analysis
    const { data: pixelData, info } = await image
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const pixels = new Uint8Array(pixelData);
    const pixelCount = pixels.length;

    // Calculate image statistics
    const stats = calculatePixelStats(pixels);
    
    // Calculate compression ratio (estimate)
    const pixelBytes = metadata.width * metadata.height * 3; // RGB
    const compressionRatio = (fileSizeMB * 1024 * 1024) / pixelBytes;

    // Detect compression artifacts (compression typically < 0.3)
    const isHighlyCompressed = compressionRatio < 0.3;

    // Assess quality factors
    const quality = {
      resolution: assessResolution(metadata.width, metadata.height),
      fileSize: assessFileSize(fileSizeMB),
      contrast: assessContrast(stats.stdDev),
      compression: assessCompression(compressionRatio, isHighlyCompressed),
      brightness: assessBrightness(stats.mean),
      texture: assessTextureQuality(pixels, metadata.width, metadata.height),
    };

    // Calculate overall quality score (0-100)
    const scores = Object.values(quality).map(q => q.score);
    const overallScore = (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1);

    return {
      filename: require('path').basename(imagePath),
      fileSize: fileSizeMB.toFixed(2),
      dimensions: `${metadata.width}x${metadata.height}`,
      format: metadata.format,
      pixelStats: stats,
      compressionRatio: compressionRatio.toFixed(3),
      isHighlyCompressed,
      quality,
      overallScore,
      recommendations: generateRecommendations(quality, overallScore),
      suitable: overallScore >= 60,
    };
  } catch (error) {
    return {
      filename: require('path').basename(imagePath),
      error: error.message
    };
  }
}

function calculatePixelStats(pixels) {
  let sum = 0;
  let sumSq = 0;
  let min = 255;
  let max = 0;

  for (let i = 0; i < pixels.length; i++) {
    const pixel = pixels[i];
    sum += pixel;
    sumSq += pixel * pixel;
    min = Math.min(min, pixel);
    max = Math.max(max, pixel);
  }

  const mean = sum / pixels.length;
  const variance = (sumSq / pixels.length) - (mean * mean);
  const stdDev = Math.sqrt(variance);

  return { mean: mean.toFixed(1), stdDev: stdDev.toFixed(1), min, max };
}

function assessResolution(width, height) {
  let score = 0;
  let feedback = '';

  if (width < 400 || height < 400) {
    score = 20;
    feedback = 'VERY LOW - Image too small, text will be hard to read';
  } else if (width < 800 || height < 800) {
    score = 50;
    feedback = 'LOW - Below recommended minimum (1000px)';
  } else if (width >= 1000 && height >= 1000) {
    score = 100;
    feedback = 'EXCELLENT - High resolution image';
  } else {
    score = 75;
    feedback = 'GOOD - Acceptable resolution';
  }

  return { score, feedback, value: `${width}x${height}` };
}

function assessFileSize(sizeMB) {
  let score = 0;
  let feedback = '';

  if (sizeMB < 0.05) {
    score = 20;
    feedback = 'TINY - Heavily compressed, likely poor quality';
  } else if (sizeMB < 0.2) {
    score = 50;
    feedback = 'SMALL - Compressed, may have quality loss';
  } else if (sizeMB >= 0.5) {
    score = 100;
    feedback = 'EXCELLENT - Good file size, minimal compression';
  } else {
    score = 75;
    feedback = 'GOOD - Acceptable file size';
  }

  return { score, feedback, value: `${sizeMB} MB` };
}

function assessContrast(stdDev) {
  const contrast = parseFloat(stdDev);
  let score = 0;
  let feedback = '';

  if (contrast < 15) {
    score = 20;
    feedback = 'VERY POOR - Low contrast, text not distinct from background';
  } else if (contrast < 30) {
    score = 50;
    feedback = 'POOR - Low contrast may affect OCR accuracy';
  } else if (contrast >= 50) {
    score = 100;
    feedback = 'EXCELLENT - High contrast, clear text';
  } else {
    score = 75;
    feedback = 'GOOD - Acceptable contrast';
  }

  return { score, feedback, value: contrast };
}

function assessCompression(compressionRatio, isHighlyCompressed) {
  let score = 0;
  let feedback = '';

  if (isHighlyCompressed) {
    score = 30;
    feedback = 'EXTREME - Heavy compression artifacts detected';
  } else if (compressionRatio < 0.4) {
    score = 50;
    feedback = 'HIGH - Noticeable compression, may affect quality';
  } else {
    score = 100;
    feedback = 'MINIMAL - Low compression, high quality preserved';
  }

  return { score, feedback, value: compressionRatio };
}

function assessBrightness(mean) {
  const brightness = parseFloat(mean);
  let score = 0;
  let feedback = '';

  if (brightness < 50 || brightness > 200) {
    score = 40;
    feedback = 'EXTREME - Image too dark or too bright';
  } else if (brightness < 80 || brightness > 170) {
    score = 70;
    feedback = 'SUBOPTIMAL - Brightness outside ideal range';
  } else {
    score = 100;
    feedback = 'GOOD - Optimal brightness';
  }

  return { score, feedback, value: brightness };
}

function assessTextureQuality(pixels, width, height) {
  // Analyze high-frequency content (edges) which indicate detail preservation
  let edgeCount = 0;
  const threshold = 40;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const center = pixels[idx];
      const right = pixels[idx + 1];
      const bottom = pixels[(y + 1) * width + x];

      const dx = Math.abs(right - center);
      const dy = Math.abs(bottom - center);

      if (dx > threshold || dy > threshold) {
        edgeCount++;
      }
    }
  }

  const edgeRatio = edgeCount / (width * height);
  let score = 0;
  let feedback = '';

  if (edgeRatio < 0.01) {
    score = 30;
    feedback = 'POOR - Loss of detail/sharpness, likely over-compressed';
  } else if (edgeRatio < 0.05) {
    score = 60;
    feedback = 'FAIR - Some detail loss visible';
  } else {
    score = 100;
    feedback = 'GOOD - Sharp details preserved';
  }

  return { score, feedback, value: (edgeRatio * 100).toFixed(2) + '%' };
}

function generateRecommendations(quality, overallScore) {
  const recommendations = [];

  if (quality.fileSize.score < 70) {
    recommendations.push('📸 UPLOAD: Use original camera/scanner output, avoid WhatsApp compression');
  }
  if (quality.resolution.score < 80) {
    recommendations.push('📏 RESOLUTION: Scan/photograph at higher resolution (1000x1200+ pixels)');
  }
  if (quality.contrast.score < 70) {
    recommendations.push('☀️ LIGHTING: Improve lighting conditions when photographing');
  }
  if (quality.compression.score < 70) {
    recommendations.push('📦 COMPRESSION: Save as PNG or uncompressed JPEG instead of WhatsApp');
  }
  if (quality.brightness.score < 80) {
    recommendations.push('🔆 BRIGHTNESS: Adjust exposure to avoid too dark/bright images');
  }
  if (quality.texture.score < 80) {
    recommendations.push('✨ SHARPNESS: Ensure image is in focus and not blurry');
  }

  if (recommendations.length === 0) {
    recommendations.push('✅ IMAGE QUALITY: Good! Suitable for OCR processing');
  }

  return recommendations;
}

module.exports = {
  assessImageQuality,
  calculatePixelStats
};
