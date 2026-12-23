const mongoose = require('mongoose');

const loginLogSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true
  },
  userModel: {
    type: String,
    enum: ['Admin', 'Employee'],
    required: true
  },
  name: {
    type: String,
    default: 'User'
  },
  email: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ['super_admin', 'admin', 'employee'],
    required: true
  },
  ipAddress: {
    type: String,
    default: ''
  },
  userAgent: {
    type: String,
    default: ''
  },
  loginAt: {
    type: Date,
    default: Date.now
  },
  logoutAt: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: ['active', 'logged_out'],
    default: 'active'
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('LoginLog', loginLogSchema);
