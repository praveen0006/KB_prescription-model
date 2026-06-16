# BLU+ Prescription Digitization System

A comprehensive AI-powered prescription digitization platform that combines a React Native mobile frontend with a Node.js backend to automatically extract and organize prescription information.

## Project Structure

```
KB_prescription model/
├── backend/              # Node.js Express API
│   ├── src/
│   │   ├── server.js    # Main application entry
│   │   ├── config/      # Database & API configurations
│   │   ├── routes/      # API endpoints
│   │   ├── controllers/ # Request handlers
│   │   ├── services/    # Business logic
│   │   ├── models/      # Database models
│   │   ├── middleware/  # Auth, error handling
│   │   ├── utils/       # OCR, pharma registry, abbreviations
│   │   └── migrations/  # Database schemas
│   ├── package.json
│   ├── .env.example
│   └── uploads/         # Temporary file storage
│
├── docs/                 # Project documentation & guides
│   ├── ARCHITECTURE.md   # Architectural breakdown
│   ├── API_DOCUMENTATION.md # Complete API reference
│   └── ...              # System specifications & reports
│
└── frontend/            # React Native mobile app
    ├── src/
    │   ├── screens/     # UI screens (Camera, Polling, Correction)
    │   ├── components/  # Reusable UI components
    │   ├── services/    # API client
    │   ├── store/       # State management (Zustand)
    │   ├── hooks/       # Custom React hooks (Polling)
    │   └── utils/       # Helper utilities
    └── package.json
```

## Project Documentation

A wealth of detailed documentation is available in the [docs/](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/) directory to help you understand, build, and debug the system:

### Core Guides & Specs
*   **[Quick Start Guide](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/QUICK_START.md)**: Get the backend and frontend up and running quickly.
*   **[Architecture Details](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/ARCHITECTURE.md)**: Deep dive into the system design, modular structures, and data flows.
*   **[API Documentation](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/API_DOCUMENTATION.md)**: Fully documented REST API endpoints, request payloads, and response contracts.
*   **[Technical Specification](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/TECHNICAL_SPECIFICATION.md)**: System limits, security specs, and data definitions.
*   **[Product Requirements (PRD)](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/BLU_Prescription_Digitization_PRD_v2.docx)**: The core product vision and requirement specification doc.

### AI & OCR Pipeline Guides
*   **[OCR Fallback Workflow](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/OCR_FALLBACK_WORKFLOW.md)** & **[Implementation Details](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/OCR_FALLBACK_IMPLEMENTATION.md)**: Details on primary Tesseract processing and EasyOCR failover mechanism.
*   **[LLM Fallback Guide](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/LLM_FALLBACK_GUIDE.md)**: Configuration for failover and model switching between Groq (Mixtral) and Google Gemini.
*   **[OCR Fallback Quick Reference](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/QUICK_REFERENCE_OCR_FALLBACK.md)**: Cheat sheet for running OCR and checking confidence.

### Database Setup
*   **[MongoDB Setup Guide](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/MONGODB_SETUP.md)** & **[Migration Plan](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/MONGODB_MIGRATION.md)**: Steps for moving from the current lightweight JSON-file database to MongoDB.

### Status Reports & Debugging
*   **[Debugging Report](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/DEBUG_REPORT.md)** & **[Debugging Complete](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/DEBUGGING_COMPLETE.md)**: Documentation of resolved TypeScript errors, package version conflicts, and backend database fixes.
*   **[Comprehensive Analysis](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/COMPREHENSIVE_ANALYSIS.md)**: Assessment of OCR latency, parsing accuracy, and optimizations.
*   **[Project Status](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/PROJECT_STATUS.md)** & **[Final Project Status](file:///c:/Users/Akula/Downloads/KB_prescription%20model/docs/FINAL_PROJECT_STATUS.md)**: Development milestones and future roadmap.


## Technology Stack

### Backend
- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: MySQL 8.0+
- **LLM**: Groq API (Mixtral-8x7b)
- **Image Processing**: Sharp, Tesseract.js
- **PDF Processing**: pdf-parse
- **Caching**: Redis (optional)
- **File Upload**: Multer

### Frontend
- **Framework**: React Native
- **Language**: TypeScript
- **State Management**: Zustand
- **HTTP Client**: Axios
- **Camera**: react-native-camera
- **Navigation**: React Navigation
- **Permissions**: react-native-permissions

## Features

### Mobile App (React Native)
1. **Document Capture**
   - Camera integration for real-time prescription photography
   - Image quality validation (blur, contrast detection)
   - Gallery upload for pre-existing prescriptions

2. **Asynchronous Processing**
   - Non-blocking UI with background polling
   - 2-second polling interval
   - 30-second timeout with recovery options
   - Real-time status tracking

3. **Data Verification**
   - Visual confidence indicators
   - Unverified medicine flagging
   - Missing field highlighting
   - Inline data correction interface

4. **Medical Phrase Expansion**
   - Abbreviation expansion (BD → Twice daily, TDS → Three times daily)
   - Frequency normalization
   - Timing instructions

### Backend API
1. **Prescription Ingestion**
   - `POST /v1/prescriptions/digitize` - Upload and start processing
   - Synchronous image quality validation
   - File size limits (20MB max)

2. **Job Status Management**
   - `GET /v1/prescriptions/jobs/{jobId}` - Poll job status
   - Structured data response with confidence scores
   - Error tracking and recovery information

3. **Data Correction**
   - `PATCH /v1/prescriptions/jobs/{jobId}/corrections` - Save user edits
   - Field-level correction tracking
   - No automatic persistence without user confirmation

4. **Processing Pipeline**
   - OCR text extraction from images/PDFs
   - Groq LLM-powered data structuring
   - Indian pharmaceutical registry matching (CDSCO/Jan Aushadhi)
   - Confidence scoring and review flagging

## API Contracts

### POST /v1/prescriptions/digitize
**Request:**
```
Authorization: Bearer <token>
Content-Type: multipart/form-data

file: [Binary JPG/PNG/PDF, max 20MB]
language_hint: en|hi|en+hi (optional)
```

**Response (202 Accepted):**
```json
{
  "job_id": "rxd_a1b2c3d4",
  "status": "queued",
  "poll_url": "/v1/prescriptions/jobs/rxd_a1b2c3d4",
  "estimated_seconds": 8
}
```

**Error Response (400 Bad Request):**
```json
{
  "error": "IMAGE_TOO_BLURRY",
  "message": "Image is too blurry. Please capture a clearer photo."
}
```

### GET /v1/prescriptions/jobs/{jobId}
**Response (200 OK):**
```json
{
  "job_id": "rxd_a1b2c3d4",
  "status": "completed",
  "patient_name": "Rahul Sharma",
  "doctor_name": "Dr. A.K. Roy",
  "hospital_name": "Apollo Clinic",
  "date": "2026-05-22",
  "medications": [
    {
      "medicine_name": "Paracetamol 650mg",
      "dosage": "1 tablet",
      "frequency": "Three times daily",
      "duration": "5 days",
      "db_matched": true
    }
  ],
  "notes": "Take after food",
  "confidence_score": 0.88,
  "review_required": false,
  "llm_provider_used": "groq",
  "processing_ms": 4200
}
```

### PATCH /v1/prescriptions/jobs/{jobId}/corrections
**Request:**
```json
{
  "corrections": [
    {
      "field_name": "medications[0].medicine_name",
      "original_value": "Pyracitamol 650mg",
      "corrected_value": "Paracetamol 650mg"
    }
  ]
}
```

## Setup Instructions

### Backend Setup

1. **Install Dependencies**
   ```bash
   cd backend
   npm install
   ```

2. **Configure Environment**
   ```bash
   cp .env.example .env
   # Edit .env with your settings:
   # - DB_HOST, DB_USER, DB_PASSWORD
   # - GROQ_API_KEY
   # - JWT_SECRET
   ```

3. **Database Setup**
   ```bash
   # Create MySQL database
   mysql -u root -p
   CREATE DATABASE blu_prescription;
   
   # Run migrations
   npm run migrate
   ```

4. **Start Server**
   ```bash
   npm run dev    # Development with auto-reload
   npm start      # Production
   ```

5. **Optional: Enable EasyOCR fallback**
   ```bash
   # Install Python package (in your Python environment)
   pip install easyocr

   # In backend/.env
   ENABLE_EASYOCR=true
   OCR_PROVIDER=tesseract
   EASYOCR_CONFIDENCE_THRESHOLD=45
   EASYOCR_MIN_CHARCOUNT=30
   EASYOCR_LANGUAGES=en,hi
   EASYOCR_PYTHON_CMD=python
   ```
   Notes:
   - Keep `OCR_PROVIDER=tesseract` for speed and use EasyOCR only as fallback on low-confidence results.
   - Set `OCR_PROVIDER=easyocr` only if you want EasyOCR as the primary OCR engine.

### Frontend Setup

1. **Install Dependencies**
   ```bash
   cd frontend
   npm install
   ```

2. **Run on Android**
   ```bash
   npm run android
   ```

3. **Run on iOS**
   ```bash
   npm run ios
   ```

## State Management Architecture

### Prescription Store (Zustand)
```typescript
{
  prescriptionData: PrescriptionData | null
  isPolling: boolean
  pollCount: number
  errorMessage: string | null
  pollingStartTime: number | null
}
```

### Polling Mechanism
- Interval: 2 seconds
- Max duration: 30 seconds (15 cycles)
- Terminal states: `completed`, `failed`
- Timeout recovery: Offer retry or manual entry

## Error Handling

### Frontend Error States
- **IMAGE_TOO_BLURRY**: Reset camera, prompt retake
- **LOW_CONTRAST**: Alert user about lighting
- **FILE_TOO_LARGE**: Reject >20MB files
- **POLLING_TIMEOUT**: Show recovery screen with options

### Backend Error Responses
- **400**: Validation or image quality errors
- **401**: Authentication failures
- **404**: Job not found
- **500**: Server/processing errors

## Privacy & Compliance

- **DPDP Act Compliance**: Images purged immediately after upload
- **100ms Cache Cleanup**: Local files removed post-upload
- **No Auto-Persistence**: Data requires explicit user confirmation
- **Secure Token Auth**: Bearer token validation on all endpoints

## Performance Targets

- **Initial Response**: <500ms (202 Accepted)
- **Processing Time**: ≤10 seconds @ p95
- **Job Resolution**: 500ms after file transmission
- **Polling Overhead**: 2 requests/second
- **UI Responsiveness**: Non-blocking after capture

## Development Guidelines

### Adding New Features

1. **New API Endpoint**
   - Add route in `backend/src/routes/`
   - Add controller in `backend/src/controllers/`
   - Add service logic in `backend/src/services/`
   - Update error handler for new error codes

2. **New UI Screen**
   - Create screen component in `frontend/src/screens/`
   - Add navigation in main app navigator
   - Add store state if needed
   - Handle error boundaries

3. **Database Schema Changes**
   - Add migration in `backend/src/migrations/`
   - Update model in `backend/src/models/`
   - Test schema compatibility

## Testing

### Backend Tests
```bash
cd backend
npm test                    # Run all tests
npm test -- --coverage     # With coverage
npm test -- --watch        # Watch mode
```

### Frontend Tests
```bash
cd frontend
npm test                    # Jest tests
npm run type-check         # TypeScript validation
```

## Deployment

### Backend Deployment
```bash
# Production build
npm install --production
npm start

# Using PM2
pm2 start src/server.js --name blu-prescription
```

### Frontend Deployment
```bash
# iOS
eas build --platform ios

# Android
eas build --platform android
```

## Troubleshooting

### Common Issues

1. **"Database connection failed"**
   - Verify MySQL is running
   - Check DB credentials in .env
   - Ensure database exists

2. **"Groq API key invalid"**
   - Verify GROQ_API_KEY in .env
   - Check API quota/limits
   - Test with `npm run test-groq`

3. **"Image quality validation error"**
   - Ensure image meets minimum resolution (400x400)
   - Check contrast levels (std dev > 20)
   - Verify Laplacian blur score

4. **"Polling timeout"**
   - Check backend processing performance
   - Verify network connectivity
   - Review server logs for errors

## Support & Maintenance

- **Issues**: Report bugs with reproduction steps
- **Documentation**: Update API docs on schema changes
- **Monitoring**: Track polling timeout rates
- **Updates**: Regular dependency security updates

## License

Internal use only - BLU+ Platform

## Contact

- **Product Owner**: Praveen Akula
- **Team**: AntiGravity Engineering & Design
- **Status**: Development Phase
