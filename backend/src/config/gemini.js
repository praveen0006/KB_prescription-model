require('dotenv').config();
const { GoogleGenerativeAI } = require('@google/generative-ai');

let gemini = null;

if (process.env.GEMINI_API_KEY) {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  gemini = genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || 'gemini-1.5-flash',
  });
} else {
  console.warn('⚠️  GEMINI_API_KEY not configured - Gemini will be unavailable');
}

module.exports = gemini;
