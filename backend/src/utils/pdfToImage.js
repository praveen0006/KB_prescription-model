const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const PDFJS = require('../../node_modules/pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js');

// Polyfill browser Image class to prevent legacy PDFJS crashes in Node.js
if (typeof global.Image === 'undefined') {
  global.Image = class Image {};
}

// Disable workers to avoid child process threading conflicts in Node
PDFJS.disableWorker = true;

/**
 * Extracts embedded page images from a scanned PDF file and saves them as PNGs.
 * Uses the pre-existing pdf.js and sharp libraries. No new dependencies.
 * @param {string} pdfPath - Absolute path to the PDF file
 * @returns {Promise<Array<string>>} Array of paths to the extracted page images
 */
async function convertPdfToImages(pdfPath) {
  console.log(`🖼️ Automatically extracting page images from PDF: ${path.basename(pdfPath)}`);
  const fileBuffer = fs.readFileSync(pdfPath);
  const doc = await PDFJS.getDocument({
    data: fileBuffer,
    nativeImageDecoderSupport: 'none'
  });
  const numPages = doc.numPages;
  const imagePaths = [];

  for (let i = 1; i <= numPages; i++) {
    const page = await doc.getPage(i);
    const operatorList = await page.getOperatorList();
    
    // Scan for image painting operators (OPS.paintImageXObject = 85, OPS.paintJpegXObject = 82)
    for (let j = 0; j < operatorList.fnArray.length; j++) {
      const fn = operatorList.fnArray[j];
      
      if (fn === 85 || fn === 82) {
        const imgName = operatorList.argsArray[j][0];
        const img = page.objs.get(imgName);
        if (!img) continue;

        const tempImgPath = path.join(
          __dirname,
          `../../uploads/temp_${Date.now()}_p${i}_${imgName}.png`
        );
        
        try {
          // Case 1: Directly embedded JPEG stream (kind === 1)
          if (img.kind === 1 && img.data && img.data.length > 0) {
            let pipeline = sharp(img.data);
            const meta = await pipeline.metadata();
            
            // Upscale image if width is less than 1200px to ensure high OCR resolution
            if (meta.width && meta.width < 1200) {
              const scale = Math.max(2, Math.round(1500 / meta.width));
              pipeline = pipeline.resize(meta.width * scale, null, { kernel: sharp.kernel.lanczos3 });
            }
            
            await pipeline.png().toFile(tempImgPath);
            imagePaths.push(tempImgPath);
            console.log(`   Page ${i}: Extracted & upscaled JPEG stream -> ${path.basename(tempImgPath)}`);
            break; // Process one main image per page
          } 
          // Case 2: Raw RGB/RGBA pixel array
          else if (img.width && img.height && img.data) {
            let channels = 4;
            if (img.data.length === img.width * img.height * 3) {
              channels = 3;
            }
            
            let pipeline = sharp(Buffer.from(img.data), {
              raw: {
                width: img.width,
                height: img.height,
                channels: channels
              }
            });
            
            // Upscale image if width is less than 1200px to ensure high OCR resolution
            if (img.width < 1200) {
              const scale = Math.max(2, Math.round(1500 / img.width));
              pipeline = pipeline.resize(img.width * scale, img.height * scale, {
                kernel: sharp.kernel.lanczos3
              });
            }

            await pipeline.png().toFile(tempImgPath);
            imagePaths.push(tempImgPath);
            console.log(`   Page ${i}: Converted & upscaled raw bitmap to PNG -> ${path.basename(tempImgPath)}`);
            break; // Process one main image per page
          }
        } catch (err) {
          console.warn(`⚠️ Failed to convert image object ${imgName} on page ${i}:`, err.message);
        }
      }
    }
  }

  // If no embedded images were found, try rendering or log warning
  if (imagePaths.length === 0) {
    console.warn(`⚠️ No embedded page images found in ${path.basename(pdfPath)}`);
  }

  return imagePaths;
}

module.exports = {
  convertPdfToImages
};
