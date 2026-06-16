# Architecture Overview

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Mobile App (React Native)                     │
├─────────────────────────────────────────────────────────────────┤
│  • Camera Capture      • Polling State Machine                   │
│  • Gallery Upload      • Data Verification Form                  │
│  • Error Recovery      • Confidence Visualization                │
└────────────┬────────────────────────────────────────────────────┘
             │ HTTP/REST API (Bearer Token Auth)
             │
┌────────────▼────────────────────────────────────────────────────┐
│            Express.js Backend (Node.js)                         │
├─────────────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────────────┐   │
│  │ API Layer                                                │   │
│  ├──────────────────────────────────────────────────────────┤   │
│  │ • POST   /prescriptions/digitize                         │   │
│  │ • GET    /prescriptions/jobs/{id}                        │   │
│  │ • PATCH  /prescriptions/jobs/{id}/corrections           │   │
│  │ • GET    /health                                        │   │
│  └──────────────────────────────────────────────────────────┘   │
│                         ▲                                        │
│  ┌──────────────────────┴──────────────────────────────────┐    │
│  │ Services Layer                                          │    │
│  ├──────────────────────────────────────────────────────────┤    │
│  │ • Prescription Service (Groq LLM Integration)           │    │
│  │ • OCR Service (Tesseract.js, pdf-parse)                │    │
│  │ • Image Validation Service                              │    │
│  │ • Pharma Registry Matching                              │    │
│  │ • Abbreviation Expansion Service                        │    │
│  └──────────────────────────────────────────────────────────┘    │
│                         ▲                                        │
│  ┌──────────────────────┴──────────────────────────────────┐    │
│  │ Models & Database Layer                                 │    │
│  ├──────────────────────────────────────────────────────────┤    │
│  │ • Users Table                                           │    │
│  │ • Prescription Jobs Table (with JSON columns)           │    │
│  │ • Connection Pool (MySQL)                               │    │
│  └──────────────────────────────────────────────────────────┘    │
└────────────▲────────────────────────────────────────────────────┘
             │
┌────────────┴──────────────────────────────────────────────────┐
│           External Services                                   │
├────────────────────────────────────────────────────────────────┤
│  • Groq Cloud LLM (Mixtral-8x7b)                              │
│  • MySQL Database Server                                      │
│  • Image Processing Libraries (Sharp, Tesseract.js)          │
└────────────────────────────────────────────────────────────────┘
```

## Data Flow Diagram

```
User (Mobile App)
       │
       ├─► CaptureScreen
       │        │
       │        ├─► Take Photo / Upload File
       │        │        │
       │        │        ▼
       │        └─► Validate File (Size, Format)
       │              │
       │              ▼
       │        POST /prescriptions/digitize
       │              │ (multipart/form-data)
       │              │
       │              ▼
       │        Express Server
       │              │
       │              ├─► Quality Check (Sync)
       │              │    • Blur detection
       │              │    • Contrast validation
       │              │
       │              ├─► Return 202 Accepted + job_id
       │              │
       │              └─► Background Processing
       │                   │
       │                   ├─► Extract Text (OCR/PDF)
       │                   ├─► Call Groq LLM API
       │                   ├─► Parse JSON Response
       │                   ├─► Match Pharma Registry
       │                   ├─► Expand Abbreviations
       │                   └─► Save to Database
       │
       ├─► PollingScreen
       │        │
       │        ├─► Loop: Every 2 seconds
       │        │    GET /prescriptions/jobs/{job_id}
       │        │
       │        ├─► Check Status
       │        │    • queued/processing → Continue
       │        │    • completed → Go to CorrectionScreen
       │        │    • failed → Show Error
       │        │
       │        ├─► Timeout Check
       │        │    • > 30 seconds → Recovery Screen
       │        │
       │        └─► Display Status Updates
       │
       └─► CorrectionScreen
                │
                ├─► Display Extracted Data
                │    • Patient info
                │    • Medications with badges
                │    • Confidence indicator
                │
                ├─► User Edits Fields
                │
                ├─► Compile Corrections
                │
                ├─► PATCH /prescriptions/jobs/{id}/corrections
                │
                └─► Confirm & Save
```

## State Management Flow

```
Initial State
     │
     ▼
┌─────────────────────────────────┐
│ prescriptionData: null          │
│ isPolling: false                │
│ pollCount: 0                    │
│ errorMessage: null              │
│ pollingStartTime: null          │
└─────────────────────────────────┘
     │
     ├─► User Captures Image
     │        │
     │        ▼
     │   setPrescriptionData({
     │     job_id, status: 'queued'
     │   })
     │
     ├─► Start Polling
     │        │
     │        ▼
     │   setIsPolling(true)
     │   setPollingStartTime(now)
     │   incrementPollCount()
     │
     ├─► Polling Updates
     │        │
     │        ├─► Processing: incrementPollCount()
     │        │
     │        ├─► Completed: 
     │        │    └─► setPrescriptionData(result)
     │        │    └─► setIsPolling(false)
     │        │
     │        └─► Timeout:
     │             └─► setErrorMessage('...timeout...')
     │             └─► setIsPolling(false)
     │
     └─► User Corrections
              │
              ▼
              reset() → Back to Initial State
```

## Processing Pipeline

```
User Input (Image/PDF)
    │
    ▼
┌─────────────────────────┐
│ File Validation         │
├─────────────────────────┤
│ ✓ Size ≤ 20MB          │
│ ✓ Format (JPG/PNG/PDF) │
│ ✓ Not empty            │
└─────────────┬───────────┘
              │
              ▼
┌─────────────────────────┐
│ Image Quality Check     │
├─────────────────────────┤
│ ✓ Resolution ≥ 400x400 │
│ ✓ Blur Score > 100     │
│ ✓ Contrast Std > 20    │
└─────────────┬───────────┘
              │ ✓ Pass → Send 202 Accepted
              │ ✗ Fail → Return 400 Error
              │
              ▼
┌─────────────────────────┐
│ Background Processing   │
├─────────────────────────┤
│ 1. Extract Text (OCR)   │
│ 2. Call Groq LLM        │
│ 3. Parse JSON Response  │
│ 4. Validate Structure   │
│ 5. Match Pharma DB      │
│ 6. Expand Abbreviations │
│ 7. Calculate Confidence │
│ 8. Determine Review     │
│ 9. Save to Database     │
└─────────────┬───────────┘
              │
              ▼
┌─────────────────────────┐
│ Database Storage        │
├─────────────────────────┤
│ ✓ Job Status: completed│
│ ✓ Extracted Fields      │
│ ✓ Confidence Score      │
│ ✓ Processing Time       │
│ ✓ Review Required Flag  │
└─────────────┬───────────┘
              │
              ▼
┌─────────────────────────┐
│ User Receives Result    │
├─────────────────────────┤
│ ✓ Correction Form       │
│ ✓ Confidence Badge      │
│ ✓ Verification Flags    │
│ ✓ Missing Field Alerts  │
└─────────────────────────┘
```

## Error Handling Flow

```
Error Occurs
    │
    ├─► Image Quality Error
    │    │
    │    ├─► IMAGE_TOO_BLURRY
    │    │    └─► Reset Camera
    │    │
    │    └─► LOW_CONTRAST
    │         └─► Alert User
    │
    ├─► Network Error
    │    │
    │    ├─► Upload Fails
    │    │    └─► Retry Upload
    │    │
    │    └─► Polling Fails
    │         └─► Exponential Backoff
    │
    ├─► Processing Error
    │    │
    │    ├─► Timeout > 30s
    │    │    ├─► Show Recovery Screen
    │    │    ├─► Offer Retry
    │    │    └─► Offer Manual Entry
    │    │
    │    └─► LLM Failure
    │         └─► Show Error Message
    │
    └─► Database Error
         └─► Server Error Response
```

## Polling Mechanism

```
Start Polling
    │
    ▼
Set Timeout Timer (30 seconds)
Set Poll Interval (2 seconds)
    │
    ▼
Loop:
    │
    ├─► Check Elapsed Time
    │    │
    │    ├─ If > 30s: TIMEOUT
    │    │   └─ Break Loop
    │    │
    │    └─ If ≤ 30s: Continue
    │
    ├─► Send GET /jobs/{id}
    │
    ├─► Parse Response
    │    │
    │    ├─ Status: queued → Wait 2s, Loop
    │    │
    │    ├─ Status: processing → Wait 2s, Loop
    │    │
    │    ├─ Status: completed → Break Loop ✓
    │    │
    │    └─ Status: failed → Break Loop ✗
    │
    └─ Max Polls: 15 cycles
```

---

## Technology Justifications

### Backend
- **Express.js**: Lightweight, async-friendly, great middleware support
- **MySQL**: Reliable, proven, structured data storage
- **Groq API**: Free LLM with competitive performance (8 billion parameters)
- **Tesseract.js**: Open-source OCR, runs server-side for consistency

### Frontend
- **React Native**: Cross-platform (iOS + Android), code reuse
- **Zustand**: Simple state management, perfect for async polling
- **Axios**: Promise-based HTTP client, better than fetch
- **TypeScript**: Type safety for complex data structures

### Polling Pattern
- **Why 2-second interval**: Balances responsiveness with resource usage
- **Why 30-second timeout**: Covers 99.5% of processing times, prevents infinite loops
- **Why client-side polling**: Simplifies backend, no WebSocket complexity
