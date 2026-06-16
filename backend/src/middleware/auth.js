/**
 * Authentication Middleware
 * Validates Bearer token and extracts user information
 * 
 * Expected token format: Bearer eyJhbGciOiJIUzI1NiIs...
 * 
 * For production, install 'jsonwebtoken' package:
 *   npm install jsonwebtoken
 */

// Try to use jsonwebtoken if available, otherwise use basic validation
let jwt;
try {
  jwt = require('jsonwebtoken');
} catch (e) {
  jwt = null;
}

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key-change-in-production';

/**
 * Basic JWT validation (without jsonwebtoken library)
 * Validates token structure and decodes payload
 */
function validateJWTBasic(token) {
  // JWT format: header.payload.signature
  const parts = token.split('.');
  
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format: Expected 3 parts separated by dots');
  }

  try {
    const crypto = require('crypto');

    // Verify signature using HMAC-SHA256 (HS256)
    const [headerB64, payloadB64, signatureB64] = parts;
    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(signingInput).digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    if (signatureB64 !== expectedSig) {
      throw new Error('Invalid JWT signature');
    }
    // Decode payload (second part)
    // Add padding if needed for base64 decoding
    const payload = parts[1];
    const padded = payload + '='.repeat((4 - payload.length % 4) % 4);
    const decoded = JSON.parse(Buffer.from(padded, 'base64').toString());

    // Validate expiration if present
    if (decoded.exp) {
      const expirationTime = new Date(decoded.exp * 1000);
      if (expirationTime < new Date()) {
        throw new Error('Token has expired');
      }
    }

    // Validate issued-at if present
    if (decoded.iat) {
      const issuedAt = new Date(decoded.iat * 1000);
      if (issuedAt > new Date()) {
        throw new Error('Token issued in the future');
      }
    }

    return decoded;
  } catch (error) {
    if (error.message.includes('expired') || error.message.includes('future')) {
      throw error;
    }
    throw new Error(`Failed to decode JWT payload: ${error.message}`);
  }
}

/**
 * Validate JWT using jsonwebtoken library (if available)
 */
function validateJWTWithLibrary(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256'],
    });
    return decoded;
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new Error('Token has expired');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new Error(`Invalid JWT: ${error.message}`);
    }
    throw new Error(`JWT validation failed: ${error.message}`);
  }
}

const authMiddleware = (req, res, next) => {
  // Allow authentication bypass in development mode for easy testing
  if (process.env.NODE_ENV === 'development') {
    console.log('🚧 Dev Mode: Bypassing auth check');
    req.userId = 'dev-user';
    req.token = 'dev-token';
    req.user = { userId: 'dev-user', name: 'Dev User' };
    return next();
  }

  const authHeader = req.headers.authorization;

  if (!authHeader) {
    const error = new Error('Missing authorization header');
    error.code = 'UNAUTHORIZED';
    throw error;
  }

  // Extract token from "Bearer <token>" format
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    const error = new Error('Invalid authorization header format. Expected: Bearer <token>');
    error.code = 'UNAUTHORIZED';
    throw error;
  }

  const token = parts[1];

  if (!token || token === '' || token === 'null') {
    const error = new Error('Invalid or missing authentication token');
    error.code = 'UNAUTHORIZED';
    throw error;
  }

  // Validate JWT token
  try {
    let decoded;
    
    if (jwt) {
      // Use jsonwebtoken library if available
      decoded = validateJWTWithLibrary(token);
      console.log(`✅ JWT validated with library: ${decoded.sub || decoded.userId}`);
    } else {
      // Fall back to basic validation
      decoded = validateJWTBasic(token);
      console.log(`✅ JWT validated (basic): ${decoded.sub || decoded.userId}`);
    }

    // Extract user ID from standard JWT claims
    // Supports both 'sub' (standard) and 'userId' (custom)
    req.userId = decoded.sub || decoded.userId || 'anonymous';
    req.token = token;
    req.user = decoded; // Store full decoded token for reference
    
    next();
  } catch (error) {
    console.error(`❌ JWT validation failed: ${error.message}`);
    const authError = new Error(`Authentication failed: ${error.message}`);
    authError.code = 'UNAUTHORIZED';
    throw authError;
  }
};

module.exports = authMiddleware;
