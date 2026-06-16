# Quick Start Guide

## Prerequisites
- Node.js 16+ and npm
- MySQL 8.0+ database
- Groq API key (for LLM processing)
- React Native development environment (for mobile)
- Android Studio or Xcode (for mobile)

## Backend Setup (5 minutes)

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Create `.env` File
```bash
cp .env.example .env
```

**Edit `.env` with your settings:**
```env
PORT=3000
NODE_ENV=development

# Database
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=blu_prescription

# Groq LLM
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=mixtral-8x7b-32768

# JWT
JWT_SECRET=your_super_secret_key_here
```

### 3. Create MySQL Database
```bash
mysql -u root -p
CREATE DATABASE blu_prescription;
EXIT;
```

### 4. Run Database Migrations
```bash
npm run migrate
```

Expected output:
```
Running migrations...
✓ Users table created
✓ Prescription jobs table created
✓ All migrations completed
```

### 5. Start Backend Server
```bash
npm run dev
```

Expected output:
```
🚀 Server running on http://localhost:3000
📝 Environment: development
```

## Frontend Setup (5 minutes)

### 1. Install Dependencies
```bash
cd frontend
npm install
```

### 2. Configure API Endpoint

Edit `frontend/src/services/prescriptionAPI.ts`:
```typescript
export const prescriptionAPI = new PrescriptionAPIService(
  process.env.REACT_APP_API_URL || 'http://192.168.x.x:3000/v1'
);
```

Use your machine's IP address (not localhost) for Android emulator.

### 3. Run on Android
```bash
npm run android
```

### 4. Run on iOS
```bash
npm run ios
```

## Testing the System

### Test 1: Upload a Prescription Image

```bash
curl -X POST http://localhost:3000/v1/prescriptions/digitize \
  -H "Authorization: Bearer test_token" \
  -F "file=@prescription.jpg" \
  -F "language_hint=en"
```

Expected response:
```json
{
  "job_id": "rxd_abc123",
  "status": "queued",
  "poll_url": "/v1/prescriptions/jobs/rxd_abc123",
  "estimated_seconds": 8
}
```

### Test 2: Check Job Status

```bash
curl http://localhost:3000/v1/prescriptions/jobs/rxd_abc123 \
  -H "Authorization: Bearer test_token"
```

Polling response:
```json
{
  "job_id": "rxd_abc123",
  "status": "processing"
}
```

After processing:
```json
{
  "job_id": "rxd_abc123",
  "status": "completed",
  "patient_name": "John Doe",
  "medications": [...]
}
```

### Test 3: Save Corrections

```bash
curl -X PATCH http://localhost:3000/v1/prescriptions/jobs/rxd_abc123/corrections \
  -H "Authorization: Bearer test_token" \
  -H "Content-Type: application/json" \
  -d '{
    "corrections": [
      {
        "field_name": "medications[0].dosage",
        "original_value": "1 tb",
        "corrected_value": "1 tablet"
      }
    ]
  }'
```

## Mobile App Testing

### Test Scenario 1: Blurry Image Detection
1. Open app and navigate to camera
2. Take a very blurry photo
3. Should show: "Image Too Blurry - Please capture a clearer photo"

### Test Scenario 2: Successful Processing
1. Take a clear photo of a prescription
2. App shows polling screen with status updates
3. After completion, shows correction form
4. Edit any fields and save

### Test Scenario 3: Processing Timeout
1. Upload image but disconnect network
2. Wait 30+ seconds
3. Should show: "Processing Stalled - Retry or Manual Entry"

## Troubleshooting

### Backend Won't Start
**Error**: `Cannot find module 'groq-sdk'`
```bash
npm install
npm install groq-sdk
```

**Error**: `ECONNREFUSED - MySQL connection`
```bash
# Check MySQL is running
mysql -u root -p
# Verify DB_HOST, DB_PORT in .env
```

### Frontend Won't Build
**Error**: `RNCamera permission error`
```bash
cd frontend
npm install react-native-permissions
```

**Error**: Cannot connect to backend
- Check backend is running on correct port
- Use IP address instead of localhost for Android
- Check firewall settings

### Image Processing Fails
**Error**: `Failed to extract text from image`
- Image resolution must be at least 400x400 pixels
- Ensure Tesseract.js is properly installed
- Check image has readable text

## Project Structure Overview

```
backend/
├── src/server.js              # Main entry point
├── src/routes/                # API endpoints
├── src/controllers/           # Request handlers
├── src/services/              # Business logic
├── src/models/                # Database models
├── src/utils/                 # Helpers (OCR, pharma registry)
└── uploads/                   # Temp file storage

frontend/
├── App.tsx                    # Navigation setup
├── src/screens/               # UI screens
├── src/store/                 # State management
├── src/services/              # API client
└── src/hooks/                 # Custom hooks
```

## Next Steps

1. **Secure Authentication**: Replace Bearer token validation with real JWT
2. **Database Optimization**: Add indexes and caching
3. **Error Recovery**: Implement retry logic with exponential backoff
4. **Monitoring**: Add logging and error tracking
5. **Testing**: Write unit and integration tests
6. **Deployment**: Set up CI/CD pipeline

## Support

- Check logs: `tail -f backend/logs/app.log`
- Enable debug mode: `DEBUG=* npm run dev`
- API docs: See `API_DOCUMENTATION.md`
