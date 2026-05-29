import mongoose from 'mongoose';

const SessionLogSchema = new mongoose.Schema({
  logId:          { type: String, required: true, unique: true },
  whatsappNumber: { type: String, required: true, index: true },
  userName:       { type: String, default: 'Unknown' },
  userEmail:      { type: String, default: 'Not provided' },
  startTime:      { type: Date },
  endTime:        { type: Date },
  transcript: [{
    role:      { type: String, enum: ['user', 'bot'] },
    message:   { type: String },
    timestamp: { type: Number },
  }],
}, { timestamps: true });

export default mongoose.model('SessionLog', SessionLogSchema);