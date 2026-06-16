require('dotenv').config();
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data');

// In-memory database
const db = {
  users: [],
  prescription_jobs: [],
};

/**
 * Load database from JSON files
 */
function connectDB() {
  try {
    // Create data directory if it doesn't exist
    if (!fs.existsSync(DB_PATH)) {
      fs.mkdirSync(DB_PATH, { recursive: true });
    }

    // Load data from files if they exist
    const jobsFile = path.join(DB_PATH, 'prescription_jobs.json');
    const usersFile = path.join(DB_PATH, 'users.json');

    if (fs.existsSync(jobsFile)) {
      db.prescription_jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf-8'));
    }
    if (fs.existsSync(usersFile)) {
      db.users = JSON.parse(fs.readFileSync(usersFile, 'utf-8'));
    }

    console.log('✅ Connected to local JSON database');
    return db;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    process.exit(1);
  }
}

/**
 * Save database to JSON files
 */
function saveDB() {
  try {
    fs.writeFileSync(
      path.join(DB_PATH, 'prescription_jobs.json'),
      JSON.stringify(db.prescription_jobs, null, 2)
    );
    fs.writeFileSync(
      path.join(DB_PATH, 'users.json'),
      JSON.stringify(db.users, null, 2)
    );
  } catch (error) {
    console.error('Error saving database:', error);
  }
}

/**
 * Get database instance
 */
function getDB() {
  return db;
}

module.exports = { connectDB, saveDB, getDB };
