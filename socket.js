const { Server } = require('socket.io');
const FeeEditRequest = require('./models/FeeEditRequest');

let io = null;

function initSocket(server) {
  io = new Server(server, {
    cors: {
      origin: '*', // Allow all origins configured in express
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true
    }
  });

  io.on('connection', (socket) => {
    // console.log('Socket connected:', socket.id);

    // Register user with their role and id
    socket.on('register', (data) => {
      const { role, userId, name } = data || {};
      socket.userData = { role, userId, name };

      if (role === 'admin' || role === 'super_admin') {
        socket.join('admins');
        // console.log(`Socket ${socket.id} joined admins room`);
      }

      if (userId) {
        socket.join(`user_${userId}`);
        // console.log(`Socket ${socket.id} joined user_${userId}`);
      }
    });

    // Employee sends fee edit request
    socket.on('request_fee_edit', async (requestData) => {
      try {
        const {
          employeeId,
          employeeName,
          employeeEmail,
          studentId,
          studentName,
          studentRollNo,
          feeId,
          feeType,
          reason
        } = requestData;

        // Save request to database
        const newRequest = new FeeEditRequest({
          employeeId,
          employeeName,
          employeeEmail,
          studentId,
          studentName,
          studentRollNo,
          feeId: feeId || null,
          feeType: feeType || 'General Fee',
          reason
        });

        await newRequest.save();

        const payload = {
          requestId: newRequest._id,
          employeeId,
          employeeName,
          employeeEmail,
          studentId,
          studentName,
          studentRollNo,
          feeId,
          feeType: feeType || 'General Fee',
          reason,
          createdAt: newRequest.createdAt
        };

        // Notify all admins in real-time
        io.to('admins').emit('fee_edit_requested', payload);

        // Acknowledge back to the employee socket
        socket.emit('fee_edit_request_sent', {
          success: true,
          requestId: newRequest._id,
          message: 'Approval request sent to admin'
        });
      } catch (err) {
        console.error('Error in request_fee_edit socket event:', err);
        socket.emit('fee_edit_request_error', {
          success: false,
          message: err.message || 'Failed to submit request'
        });
      }
    });

    // Admin approves or rejects request
    socket.on('respond_fee_edit_request', async (data) => {
      try {
        const { requestId, status, adminId, adminName, rejectReason, durationMinutes } = data; // status: 'approved' | 'rejected'

        const requestDoc = await FeeEditRequest.findById(requestId);
        if (!requestDoc) {
          return socket.emit('error_response', { message: 'Request not found' });
        }

        requestDoc.status = status;
        requestDoc.actionBy = adminId;
        requestDoc.actionByName = adminName || 'Admin';
        requestDoc.actionAt = new Date();
        if (rejectReason) requestDoc.rejectReason = rejectReason;

        await requestDoc.save();

        const duration = Number(durationMinutes) || 5; // default 5 minutes
        const expiresAt = new Date(Date.now() + duration * 60 * 1000);

        const responsePayload = {
          requestId: requestDoc._id,
          studentId: requestDoc.studentId,
          feeId: requestDoc.feeId,
          feeType: requestDoc.feeType,
          status,
          adminName: requestDoc.actionByName,
          rejectReason: requestDoc.rejectReason,
          actionAt: requestDoc.actionAt,
          durationMinutes: duration,
          expiresAt: expiresAt.toISOString(),
          isOneTime: true
        };

        // Emit to specific employee room
        io.to(`user_${requestDoc.employeeId}`).emit('fee_edit_decision', responsePayload);

        // Also notify other admins so modal closes across admins
        io.to('admins').emit('fee_edit_request_handled', {
          requestId: requestDoc._id,
          status,
          handledBy: requestDoc.actionByName
        });
      } catch (err) {
        console.error('Error in respond_fee_edit_request socket event:', err);
      }
    });

    socket.on('disconnect', () => {
      // console.log('Socket disconnected:', socket.id);
    });
  });

  return io;
}

function getIO() {
  if (!io) {
    throw new Error('Socket.io has not been initialized!');
  }
  return io;
}

module.exports = { initSocket, getIO };
