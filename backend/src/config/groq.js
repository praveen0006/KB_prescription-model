require('dotenv').config();

let groq = null;

if (process.env.GROQ_API_KEY) {
  const { Groq } = require('groq-sdk');
  groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
  });
} else {
  console.warn('⚠️  GROQ_API_KEY not configured - Groq will be unavailable');
}

module.exports = groq;
