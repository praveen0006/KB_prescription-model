const { connectDB } = require('../config/database');
const { setDB } = require('../models/PrescriptionJob');
const { runMigrations } = require('./schema');

/**
 * Run database migrations
 */
function main() {
  try {
    console.log('Connecting to SQLite database...');
    const db = connectDB();
    setDB(db);
    
    console.log('Starting database migrations...');
    runMigrations();
    
    console.log('Database setup completed successfully');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

main();
