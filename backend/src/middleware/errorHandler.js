/**
 * Error Handler Middleware
 */
const errorHandler = (err, req, res, next) => {
  console.error('Error:', err);

  // Validation Error
  if (err.isJoi || err.details) {
    return res.status(400).json({
      error: 'Validation Error',
      details: err.details || err.message,
    });
  }

  // File Upload Error
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: 'FILE_TOO_LARGE',
      message: 'File size exceeds 20MB limit',
    });
  }

  if (err.code === 'LIMIT_PART_COUNT') {
    return res.status(400).json({
      error: 'INVALID_FILE_FORMAT',
      message: 'Invalid file format',
    });
  }

  // Image Quality Errors
  if (err.code === 'IMAGE_TOO_BLURRY' || err.code === 'LOW_CONTRAST') {
    return res.status(400).json({
      error: err.code,
      message: err.message || 'Image quality is too low',
    });
  }

  // Authentication Error
  if (err.code === 'UNAUTHORIZED') {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Invalid or missing authentication token',
    });
  }

  // Not Found
  if (err.code === 'NOT_FOUND') {
    return res.status(404).json({
      error: 'NOT_FOUND',
      message: err.message || 'Resource not found',
    });
  }

  // Processing Error
  if (err.code === 'PROCESSING_FAILED') {
    return res.status(500).json({
      error: 'PROCESSING_FAILED',
      message: 'Failed to process prescription',
    });
  }

  // Generic Server Error
  res.status(err.status || 500).json({
    error: 'SERVER_ERROR',
    message: process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : err.message,
  });
};

module.exports = errorHandler;
