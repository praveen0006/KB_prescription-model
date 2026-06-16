require('dotenv').config();
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const { connectDB } = require('./config/database');
const { setDB } = require('./models/PrescriptionJob');

// Routes
const prescriptionRoutes = require('./routes/prescriptions');
const jobRoutes = require('./routes/jobs');
const healthRoutes = require('./routes/health');
const publicOcrTestRoutes = require('./routes/public-ocr-tests');

// Middleware
const errorHandler = require('./middleware/errorHandler');
const requestLogger = require('./middleware/requestLogger');
const authMiddleware = require('./middleware/auth');

const app = express();

// Security Middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  credentials: true,
}));

// Body Parsing
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Request Logging
app.use(requestLogger);

// Static Files
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use('/dashboard', express.static(path.join(__dirname, '../public')));
app.use('/', express.static(path.join(__dirname, '../public')));

// Public Routes
app.use('/v1/health', healthRoutes);
app.use('/v1/ocr-tests', publicOcrTestRoutes);

// Protected Routes
app.use('/v1/prescriptions', authMiddleware, prescriptionRoutes);
app.use('/v1/prescriptions/jobs', authMiddleware, jobRoutes);
app.use('/v1/jobs', authMiddleware, jobRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global Error Handler
app.use(errorHandler);

const PORT = process.env.PORT || 3000;

/**
 * Start server with SQLite connection
 */
function startServer() {
  try {
    // Connect to SQLite
    const db = connectDB();
    setDB(db);
    
    const server = app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    });
    
    // Increase timeout for long-running OCR operations
    server.setTimeout(300000); // 5 minutes
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

module.exports = app;
