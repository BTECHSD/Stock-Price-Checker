const mongoose = require('mongoose');

const dbUri = process.env.DB || process.env.MONGO_URI;
if (dbUri) {
   mongoose.connect(dbUri, {
      useUnifiedTopology: true,
      useNewUrlParser: true
   }).then(() => {
      console.log('Connected to MongoDB');
   }).catch(err => {
      console.error('MongoDB connection error:', err.message || err);
   });
} else {
   console.log('No MongoDB connection string provided in environment; skipping DB connect.');
}

module.exports = mongoose;