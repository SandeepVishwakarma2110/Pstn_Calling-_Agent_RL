import mongoose from 'mongoose';

const UserProfileSchema = new mongoose.Schema({
  whatsappNumber: { type: String, required: true, unique: true, index: true },
  name:           { type: String, default: null },
  email:          { type: String, default: null },
  lastSummary:    { type: String, default: null },
  lastActive:     { type: Date,   default: Date.now },
}, { timestamps: true });

export default mongoose.model('UserProfile', UserProfileSchema);