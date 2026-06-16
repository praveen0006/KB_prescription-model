# MongoDB Atlas Setup Guide

This project now uses **MongoDB Atlas** instead of MySQL for data persistence.

## ✅ Why MongoDB Atlas?

- **Cloud-hosted** - No local database server needed
- **Fully managed** - Automatic backups, scaling, and maintenance
- **Free tier** - M0 cluster (512MB) perfect for development
- **Perfect for JSON** - Prescription data is naturally structured as documents
- **Real-time scalability** - Easily upgrade as usage grows

---

## 📋 Prerequisites

- MongoDB Atlas account (free at https://www.mongodb.com/cloud/atlas)
- Node.js 14+ and npm installed
- Connection string from MongoDB Atlas

---

## 🚀 Step 1: Create MongoDB Atlas Account & Cluster

### 1.1 Sign Up
- Visit: https://www.mongodb.com/cloud/atlas
- Click "Try Free"
- Sign up with email or Google account

### 1.2 Create a Cluster
- After login, click "Create" → "New Project"
- Project name: `blu-prescription`
- Click "Create Project"

### 1.3 Build a Cluster
- Click "Create a Cluster"
- Select **M0 (Free)** tier
- Cloud Provider: AWS/Google Cloud/Azure (any)
- Region: Choose closest to you
- Cluster Name: `cluster0` (or your choice)
- Click "Create Cluster"
- Wait 3-5 minutes for cluster to provision

---

## 🔑 Step 2: Get Connection String

### 2.1 Create Database User
- In MongoDB Atlas Dashboard → Cluster → Connect
- Click "Database Access"
- Click "Add a Database User"
- **Username**: `botmail805_db_user` (or your choice)
- **Password**: Create strong password (save this!)
- Click "Create User"

### 2.2 Add IP Whitelist
- Click "Network Access"
- Click "Add IP Address"
- Click "Add Current IP Address" (or "Allow Access from Anywhere" for development)
- Click "Confirm"

### 2.3 Get Connection String
- Go to Cluster → "Connect"
- Click "Drivers"
- Select "Node.js"
- Copy the connection string
- Format:
  ```
  mongodb+srv://username:password@cluster0.xxxxx.mongodb.net/database?retryWrites=true&w=majority
  ```

---

## 📝 Step 3: Configure Backend

### 3.1 Update `.env` File

Create `backend/.env`:
```env
# MongoDB Atlas
MONGODB_URI=mongodb+srv://botmail805_db_user:<db_password>@cluster0.jzwjoqe.mongodb.net/blu_prescription?retryWrites=true&w=majority

# LLM APIs
GROQ_API_KEY=your_groq_key_here
GEMINI_API_KEY=your_gemini_key_here
```

**Important:**
- Replace `<db_password>` with your actual password
- Replace `cluster0.jzwjoqe` with your actual cluster URL
- Use `blu_prescription` as database name

### 3.2 Example `.env`
```env
MONGODB_URI=mongodb+srv://your_username:your_password@your_cluster.mongodb.net/blu_prescription?retryWrites=true&w=majority
GROQ_API_KEY=gsk_your_actual_groq_key_here
GEMINI_API_KEY=AIzaSy_your_actual_gemini_key_here
PORT=3000
NODE_ENV=development
```

---

## 💻 Step 4: Install Dependencies & Run

### 4.1 Install Backend Dependencies
```bash
cd backend
npm install
```

New dependencies installed:
- `mongoose` (7.2.0) - MongoDB ODM
- `mongodb` (5.7.0) - MongoDB driver

### 4.2 Run Database Migrations
```bash
npm run migrate
```

Expected output:
```
Connecting to MongoDB Atlas...
Connected to MongoDB Atlas
Starting database migrations...
✓ Users collection initialized
✓ Prescription jobs collection initialized
All MongoDB indexes created successfully
Database setup completed successfully
```

### 4.3 Start Backend Server
```bash
npm run dev
```

Expected output:
```
Connected to MongoDB Atlas
Server running on http://localhost:3000
Environment: development
```

---

## ✅ Step 5: Verify Connection

### 5.1 Test Health Endpoint
```bash
curl http://localhost:3000/v1/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2026-05-22T10:30:00.000Z",
  "uptime": 45.234
}
```

### 5.2 Check MongoDB Atlas Dashboard
- Go to MongoDB Atlas Dashboard
- Your cluster should show "Connected"
- Go to "Metrics" → you should see data activity

---

## 🗄️ Database Structure

### Collections Created

**users** - Stores patient/user information
```javascript
{
  _id: ObjectId("..."),
  user_id: "user_123",
  email: "user@example.com",
  created_at: Date,
  updated_at: Date
}
```

**prescription_jobs** - Stores prescription processing data
```javascript
{
  _id: ObjectId("..."),
  job_id: "rxd_abc123",
  user_id: "user_123",
  file_name: "prescription.pdf",
  status: "completed",  // queued, processing, completed, failed
  patient_name: "John Doe",
  doctor_name: "Dr. Smith",
  medications: [
    {
      medicine_name: "Aspirin",
      dosage: "500mg",
      frequency: "Twice daily",
      duration: "10 days",
      db_matched: true,
      confidence_score: 0.92
    }
  ],
  confidence_score: 0.87,
  review_required: false,
  llm_provider_used: "groq",
  processing_ms: 4200,
  corrections: [
    {
      field: "patient_name",
      original_value: "Jon Doe",
      corrected_value: "John Doe",
      corrected_at: Date
    }
  ],
  created_at: Date,
  updated_at: Date
}
```

---

## 🔍 Monitoring & Debugging

### View MongoDB Collections

**Option 1: MongoDB Atlas UI**
- Go to Cluster → "Browse Collections"
- View data in real-time

**Option 2: MongoDB Compass (Local GUI)**
- Download: https://www.mongodb.com/products/compass
- Connect with: `mongodb+srv://username:password@cluster.mongodb.net/`
- Browse collections visually

**Option 3: mongosh CLI**
```bash
# Install mongosh
npm install -g mongosh

# Connect
mongosh "mongodb+srv://botmail805_db_user:password@cluster0.jzwjoqe.mongodb.net/blu_prescription"

# View collections
show collections

# Query data
db.prescription_jobs.find({}).limit(5)
```

### Common Queries

```bash
# Count prescriptions
db.prescription_jobs.countDocuments()

# Find all completed jobs
db.prescription_jobs.find({ status: "completed" })

# Find jobs for specific user
db.prescription_jobs.find({ user_id: "user_123" })

# Get average confidence score
db.prescription_jobs.aggregate([
  { $group: { _id: null, avgScore: { $avg: "$confidence_score" } } }
])
```

---

## 🚨 Troubleshooting

### Issue: "Connection refused"
**Solution:**
- Check MONGODB_URI in `.env` is correct
- Verify IP is whitelisted in MongoDB Atlas
- Check database user password is correct

### Issue: "Authentication failed"
**Solution:**
- Verify username and password in connection string
- Check special characters in password are URL-encoded
- Create new database user if needed

### Issue: "Cluster not ready"
**Solution:**
- Wait 3-5 minutes after creating cluster
- Refresh MongoDB Atlas dashboard

### Issue: "Collections not created"
**Solution:**
- Run migrations: `npm run migrate`
- Check error message in terminal
- Verify database user has "readWrite" permissions

---

## 📊 Backup & Security

### Automatic Backups
MongoDB Atlas automatically backs up data every 6 hours.
- Go to Cluster → "Backup" → View backups

### Database Security
✅ **Enabled by default:**
- Network access control (whitelist IPs)
- User authentication (username/password)
- Data encryption (in transit and at rest)

✅ **Best Practices:**
- Use strong passwords (20+ characters)
- Rotate passwords regularly
- Only whitelist necessary IPs
- Use separate users for development/production

---

## 📈 Scaling Up

### Upgrade Cluster (Paid)
- M0 (512MB) → M2/M5 (2.5GB) → M10 (10GB)
- Go to Cluster → "Upgrade" → Select tier
- Downtime: ~5 minutes during upgrade

### Connection Pooling
MongoDB handles connection pooling automatically.
- Default: Up to 1000 connections
- Mongoose manages connection pool internally

---

## 🔗 Useful Links

- MongoDB Atlas: https://www.mongodb.com/cloud/atlas
- Mongoose Docs: https://mongoosejs.com/
- MongoDB Driver: https://www.mongodb.com/docs/drivers/node/
- Connection String: https://www.mongodb.com/docs/manual/reference/connection-string/

---

## ✨ Next Steps

1. ✅ Create MongoDB Atlas account & cluster
2. ✅ Get connection string
3. ✅ Update `backend/.env`
4. ✅ Run `npm install` and `npm run migrate`
5. ✅ Start backend with `npm run dev`
6. 🚀 Ready to test prescription digitization!

**Questions?** Check the troubleshooting section or refer to MongoDB documentation.
