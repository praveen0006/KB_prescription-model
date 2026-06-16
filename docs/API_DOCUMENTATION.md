# API Documentation - BLU+ Prescription Digitization

## Overview
This document describes the REST API endpoints for the BLU+ Prescription Digitization system. All endpoints require authentication via Bearer token in the `Authorization` header.

## Base URL
```
http://localhost:3000/v1
```

## Authentication
All API endpoints (except `/health`) require the following header:
```
Authorization: Bearer <JWT_TOKEN>
```

## Rate Limiting
- Requests per minute: 60
- File upload size limit: 20MB
- Concurrent processing jobs per user: 5

---

## Endpoints

### 1. Health Check

**GET** `/health`

Check if the API server is running and healthy.

**Response (200 OK):**
```json
{
  "status": "healthy",
  "timestamp": "2026-05-22T10:30:45.123Z",
  "uptime": 3600.45
}
```

---

### 2. Digitize Prescription

**POST** `/prescriptions/digitize`

Upload a prescription image or PDF for digitization. This endpoint performs synchronous image quality validation and returns immediately with a job ID for asynchronous processing.

**Headers:**
```
Authorization: Bearer <token>
Content-Type: multipart/form-data
```

**Request Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| file | File | Yes | Prescription image (JPG, PNG) or PDF. Max 20MB. |
| language_hint | String | No | Language hint: `en`, `hi`, or `en+hi`. Default: `en` |

**Request Example:**
```bash
curl -X POST http://localhost:3000/v1/prescriptions/digitize \
  -H "Authorization: Bearer your_token" \
  -F "file=@prescription.jpg" \
  -F "language_hint=en+hi"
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

**Error Responses (400 Bad Request):**

| Error Code | Message | Action |
|------------|---------|--------|
| `IMAGE_TOO_BLURRY` | Image is too blurry | Retake photo with better focus |
| `LOW_CONTRAST` | Image contrast too low | Improve lighting and try again |
| `FILE_TOO_LARGE` | File exceeds 20MB | Upload smaller file |
| `INVALID_FILE_FORMAT` | Only JPG, PNG, PDF allowed | Use supported format |
| `NO_FILE_PROVIDED` | File parameter is missing | Include file in request |

**Error Example:**
```json
{
  "error": "IMAGE_TOO_BLURRY",
  "message": "Image is too blurry. Please capture a clearer photo."
}
```

---

### 3. Get Job Status

**GET** `/prescriptions/jobs/{jobId}`

Poll the status of a prescription processing job. Returns results when processing is complete.

**Headers:**
```
Authorization: Bearer <token>
```

**URL Parameters:**
- `jobId` (string, required): Job ID returned from digitize endpoint (e.g., `rxd_a1b2c3d4`)

**Request Example:**
```bash
curl http://localhost:3000/v1/prescriptions/jobs/rxd_a1b2c3d4 \
  -H "Authorization: Bearer your_token"
```

**Response (200 OK) - Pending:**
```json
{
  "job_id": "rxd_a1b2c3d4",
  "status": "processing"
}
```

**Response (200 OK) - Completed:**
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
    },
    {
      "medicine_name": "Cough Syrup Brand-X",
      "dosage": "5 mL",
      "frequency": "Twice daily",
      "duration": "7 days",
      "db_matched": false
    }
  ],
  "notes": "Take medication after food. Avoid dairy products with antibiotics.",
  "confidence_score": 0.87,
  "review_required": false,
  "llm_provider_used": "groq",
  "processing_ms": 3400
}
```

**Response (200 OK) - Failed:**
```json
{
  "job_id": "rxd_a1b2c3d4",
  "status": "failed",
  "error_message": "Unable to extract medication information from prescription image"
}
```

**Error Responses:**

| Status | Error | Description |
|--------|-------|-------------|
| 404 | `NOT_FOUND` | Job ID does not exist or has expired |
| 401 | `UNAUTHORIZED` | Invalid or missing authentication token |

---

### 4. Save Corrections

**PATCH** `/prescriptions/jobs/{jobId}/corrections`

Save user corrections to the digitized prescription data. This should be called after user verifies and edits fields on the mobile app.

**Headers:**
```
Authorization: Bearer <token>
Content-Type: application/json
```

**URL Parameters:**
- `jobId` (string, required): Job ID from get status endpoint

**Request Body:**
```json
{
  "corrections": [
    {
      "field_name": "medications[0].medicine_name",
      "original_value": "Pyracitamol 650mg",
      "corrected_value": "Paracetamol 650mg"
    },
    {
      "field_name": "patient_name",
      "original_value": "Rahul",
      "corrected_value": "Rahul Sharma"
    }
  ]
}
```

**Field Name Format:**
- Root level: `field_name` (e.g., `patient_name`, `doctor_name`, `notes`)
- Medication array: `medications[index].field_name` (e.g., `medications[0].dosage`)

**Request Example:**
```bash
curl -X PATCH http://localhost:3000/v1/prescriptions/jobs/rxd_a1b2c3d4/corrections \
  -H "Authorization: Bearer your_token" \
  -H "Content-Type: application/json" \
  -d '{
    "corrections": [
      {
        "field_name": "medications[0].frequency",
        "original_value": "TDS",
        "corrected_value": "Twice daily"
      }
    ]
  }'
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Corrections saved",
  "job_id": "rxd_a1b2c3d4"
}
```

**Error Responses:**

| Status | Error | Description |
|--------|-------|-------------|
| 400 | `INVALID_REQUEST` | Corrections must be an array |
| 400 | `INVALID_CORRECTION` | Missing field_name or corrected_value |
| 404 | `NOT_FOUND` | Job ID not found |
| 401 | `UNAUTHORIZED` | Invalid authentication |

---

## Data Types

### Medication Object
```typescript
{
  medicine_name: string;        // Name of medication
  dosage: string | null;        // Amount per dose (e.g., "1 tablet", "5 mL")
  frequency: string | null;     // Frequency (e.g., "Three times daily")
  duration: string | null;      // Duration (e.g., "5 days")
  db_matched: boolean;          // Whether matched in CDSCO registry
}
```

### Prescription Job Object
```typescript
{
  job_id: string;               // Unique job identifier
  status: "queued" | "processing" | "completed" | "failed";
  patient_name: string | null;
  doctor_name: string | null;
  hospital_name: string | null;
  date: string | null;          // ISO format (YYYY-MM-DD)
  medications: Medication[];
  notes: string | null;
  confidence_score: number;     // 0.0 to 1.0
  review_required: boolean;     // Whether manual review needed
  llm_provider_used: string;    // "groq"
  processing_ms: number;        // Processing time in milliseconds
  error_message?: string;       // Only if status is "failed"
}
```

---

## Polling Guidelines

### Polling Loop
1. Call `POST /prescriptions/digitize` → Get `job_id`
2. Wait 2 seconds
3. Call `GET /prescriptions/jobs/{jobId}`
4. If status is `processing` or `queued`, go to step 2
5. If status is `completed`, proceed to verification
6. If status is `failed`, show error to user
7. If polling exceeds 30 seconds (15 cycles), show timeout screen

### Implementation Example (JavaScript)
```javascript
async function pollPrescriptionStatus(jobId) {
  const maxPolls = 15;
  let pollCount = 0;

  while (pollCount < maxPolls) {
    const response = await fetch(`/v1/prescriptions/jobs/${jobId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    
    const data = await response.json();

    if (data.status === 'completed') {
      return data;
    }

    if (data.status === 'failed') {
      throw new Error(data.error_message);
    }

    pollCount++;
    if (pollCount < maxPolls) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  throw new Error('Processing timeout');
}
```

---

## Error Handling

### Common Error Scenarios

**1. Image Quality Error (Synchronous)**
- **When**: Immediately after upload
- **Status**: 400
- **Action**: Show user alert, allow retake

**2. Processing Timeout**
- **When**: After 30 seconds of polling
- **Status**: Polling completes with no terminal status
- **Action**: Show recovery screen with retry option

**3. Network Error**
- **When**: During file upload or polling
- **Status**: Network timeout
- **Action**: Retry with exponential backoff

**4. Job Expired**
- **When**: Polling after job expires (>24 hours)
- **Status**: 404
- **Action**: Request user to start over

---

## Rate Limiting Headers

All responses include rate limit info:
```
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 59
X-RateLimit-Reset: 1653382800
```

---

## CORS Configuration

If frontend is on different domain:
```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, PATCH, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization
```

---

## Changelog

### v1.0.0 (2026-05-22)
- Initial release
- Prescription digitization with Groq LLM
- Image quality validation
- Polling-based job status
- User correction handling
