# OCR Comparison Summary

- Localhost Tesseract test: `POST http://127.0.0.1:3000/v1/ocr-tests/ocr-diagnose` on `85.jpg` returned real OCR text, 636 characters long, with confidence `54`.
- Donut localhost test: `POST http://127.0.0.1:5001/infer` on the same image still returned only placeholder dot text.
- Result: Tesseract is the stronger local baseline on this image. Donut is running locally, but this model/image pair is not producing usable text yet.
