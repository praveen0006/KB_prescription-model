# LLM Fallback Configuration

## Overview

The prescription digitization system now supports dual LLM providers with automatic fallback:
- **Primary**: Groq (Mixtral-8x7b) - Faster, optimized for edge
- **Fallback**: Google Gemini - Higher accuracy, good reliability

If Groq fails or is unavailable, the system automatically falls back to Gemini.

---

## Setup

### 1. Get API Keys

**Groq API Key:**
- Visit: https://console.groq.com/keys
- Create new API key
- Copy key

**Google Gemini API Key:**
- Visit: https://aistudio.google.com/apikey
- Create new API key
- Copy key

### 2. Configure `.env`

Create `backend/.env`:
```env
# Groq API (Primary)
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=mixtral-8x7b-32768

# Gemini API (Backup)
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-pro

# LLM Provider
PRIMARY_LLM_PROVIDER=groq
```

### 3. Install Dependencies

```bash
cd backend
npm install
```

New dependency added:
- `@google/generative-ai` - Google Gemini SDK

---

## How It Works

### Processing Flow

```
User uploads prescription
         ↓
      Validate image quality
         ↓
      Extract text (OCR/PDF)
         ↓
   Try Groq LLM Processing
         ↓
    ✓ Success? → Use result (provider: "groq")
    ✗ Failed? ↓
   Try Gemini LLM Processing
         ↓
    ✓ Success? → Use result (provider: "gemini")
    ✗ Failed? ↓
   Return error
```

### Code Logic

**File**: `backend/src/services/prescriptionService.js`

```javascript
async function processWithLLMFallback(userPrompt) {
  // Try Groq first
  if (groq) {
    try {
      return await processWithGroq(userPrompt);
    } catch (error) {
      console.warn('⚠️  Groq failed:', error.message);
    }
  }

  // Fallback to Gemini
  if (gemini) {
    try {
      return await processWithGemini(userPrompt);
    } catch (error) {
      console.warn('⚠️  Gemini failed:', error.message);
    }
  }

  throw new Error('All LLM providers failed');
}
```

---

## API Response

The response now includes which provider was used:

```json
{
  "job_id": "rxd_abc123",
  "status": "completed",
  "patient_name": "John Doe",
  "medications": [...],
  "confidence_score": 0.87,
  "llm_provider_used": "groq",  // or "gemini"
  "processing_ms": 4200
}
```

---

## Fallback Scenarios

### Scenario 1: Both Working
- Groq used (faster)
- Response time: ~3-5 seconds

### Scenario 2: Groq Down
- Automatically falls back to Gemini
- Response time: ~8-12 seconds
- No user impact

### Scenario 3: Both Down
- Error response: `All LLM providers failed`
- User sees error and can retry

### Scenario 4: Only Groq Available
- Uses Groq only
- No fallback available

### Scenario 5: Only Gemini Available
- Uses Gemini directly
- Slightly slower but still functional

---

## Configuration Options

### Set Primary Provider (Optional)

Edit `backend/.env`:
```env
PRIMARY_LLM_PROVIDER=gemini  # Use Gemini as primary
```

Then update `backend/src/services/prescriptionService.js` to switch order:
```javascript
// Try Gemini first (if PRIMARY_LLM_PROVIDER=gemini)
// Then fallback to Groq
```

### Disable Fallback

Remove `GEMINI_API_KEY` from `.env` to use Groq only.

---

## Performance Comparison

| Metric | Groq | Gemini |
|--------|------|--------|
| Response Time | 3-5s | 8-12s |
| Cost | $0.0002/req | Free (100 req/min) |
| Model | Mixtral-8x7b | Gemini Pro |
| Accuracy | ~87% | ~90% |

---

## Monitoring & Logging

### Check Which Provider is Being Used

Look at server logs:
```
📊 Attempting Groq LLM processing...
```
or
```
📊 Attempting Gemini LLM processing (fallback)...
```

### Error Logs

```
⚠️  Groq failed: API rate limit exceeded
⚠️  Attempting Gemini LLM processing (fallback)...
```

---

## Troubleshooting

### "Groq not configured"
- Verify `GROQ_API_KEY` in `.env`
- Restart server: `npm run dev`

### "Gemini not configured"
- Verify `GEMINI_API_KEY` in `.env`
- Restart server: `npm run dev`

### "All LLM providers failed"
- Check both API keys are valid
- Verify API quota/rate limits
- Check network connectivity

### Gemini Processing is Slow
- Normal for free tier
- Consider upgrading to Gemini Pro API
- Or ensure Groq is working as primary

---

## Cost Estimation

**Monthly Cost** (1000 prescriptions/month):

- **Groq**: ~$0.20 (when primary fails to Gemini)
- **Gemini**: Free (100 req/min = 6000/hour = sufficient)
- **Hybrid**: Minimal cost with high reliability

---

## Security Notes

✅ **API keys stored in `.env` only**
- Never commit `.env` to Git
- `.env` is in `.gitignore`
- Use environment variables in production

✅ **Rate Limiting**
- Groq: Implement request throttling
- Gemini: 100 requests/minute (free tier)
- Add queue system for production

---

## Next Steps

1. Get both API keys
2. Add to `.env`
3. Run `npm install`
4. Start backend: `npm run dev`
5. Test prescription upload
6. Monitor logs for provider usage
