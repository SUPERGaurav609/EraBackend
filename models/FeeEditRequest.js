const mongoose = require('mongoose');

const feeEditRequestSchema = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  employeeName: {
    type: String,
    required: true
  },
  employeeEmail: {
    type: String
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true
  },
  studentName: {
    type: String,
    required: true
  },
  studentRollNo: {
    type: String
  },
  feeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Fee'
  },
  feeType: {
    type: String
  },
  reason: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  actionBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin'
  },
  actionByName: {
    type: String
  },
  actionAt: {
    type: Date
  },
  rejectReason: {
    type: String
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('FeeEditRequest', feeEditRequestSchema);
