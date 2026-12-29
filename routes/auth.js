const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const Admin = require('../models/Admin');
const Employee = require('../models/Employee');
const LoginLog = require('../models/LoginLog');
const auth = require('../middleware/auth');
const { createDatabaseBackup, getBackupDir, setBackupDir, listBackups } = require('../utils/backup');

const router = express.Router();

/**
 * CREATE ADMIN
 */
router.post('/create', async (req, res) => {
  // console.log('POST /api/auth/create called');
  // console.log('Request body:', req.body);
  try {
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const existingAdmin = await Admin.findOne({ email });
    if (existingAdmin) {
      return res.status(400).json({ message: 'Admin already exists' });
    }

    const admin = new Admin({ email, password });
    await admin.save();

    // console.log('Admin created successfully');
    res.status(201).json({
      success: true,
      message: 'Admin created successfully'
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * ADMIN LOGIN
 */
router.post('/login', async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    // console.log('Login attempt:', { email, password: '***' });

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const admin = await Admin.findOne({ email });
    // console.log('Admin found:', admin ? 'Yes' : 'No');
    
    if (!admin) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isMatch = await admin.comparePassword(password);
    // console.log('Password match:', isMatch);
    
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: admin._id },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    let logId = null;
    try {
      const log = await LoginLog.create({
        userId: admin._id,
        userModel: 'Admin',
        name: admin.name || 'Admin',
        email: admin.email,
        role: admin.role || 'super_admin',
        ipAddress: req.ip || req.headers['x-forwarded-for'] || '',
        userAgent: req.headers['user-agent'] || '',
        loginAt: new Date(),
        status: 'active'
      });
      logId = log._id;
    } catch (logErr) {
      // Non-fatal log error
    }

    createDatabaseBackup('login').catch(() => {});

    res.json({
      success: true,
      message: 'Login successful',
      token,
      logId,
      admin: {
        id: admin._id,
        email: admin.email,
        name: admin.name || 'Admin',
        role: admin.role || 'super_admin'
      }
    });

  } catch (error) {
    // console.error('Login error:', error);
    res.status(500).json({ message: error.message });
  }
});

/**
 * EMPLOYEE LOGIN
 */
router.post('/employee-login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const employee = await Employee.findOne({ email: email.trim().toLowerCase() })
      .populate('departments', 'name');
    
    if (!employee) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isMatch = await employee.comparePassword(password);
    
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: employee._id, role: employee.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    let logId = null;
    try {
      const log = await LoginLog.create({
        userId: employee._id,
        userModel: 'Employee',
        name: employee.name,
        email: employee.email,
        role: employee.role || 'employee',
        ipAddress: req.ip || req.headers['x-forwarded-for'] || '',
        userAgent: req.headers['user-agent'] || '',
        loginAt: new Date(),
        status: 'active'
      });
      logId = log._id;
    } catch (logErr) {
      // Non-fatal log error
    }

    createDatabaseBackup('login').catch(() => {});

    res.json({
      success: true,
      message: 'Login successful',
      token,
      logId,
      user: {
        id: employee._id,
        email: employee.email,
        name: employee.name,
        role: employee.role,
        departments: employee.departments,
        permissions: employee.permissions
      }
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * GET CURRENT USER
 */
router.get('/me', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if it's admin or employee
    let user = await Admin.findById(decoded.id)
      .select('-password')
      .populate('departments', 'name');

    if (!user) {
      user = await Employee.findById(decoded.id)
        .select('-password')
        .populate('departments', 'name');
      if (user && !user.isActive) {
        return res.status(401).json({ message: 'Employee account is inactive' });
      }
    }
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      success: true,
      user: {
        id: user._id,
        email: user.email,
        name: user.name || 'Admin',
        phone: user.phone || '',
        role: user.role,
        departments: user.departments || [],
        permissions: user.permissions
      }
    });

  } catch (error) {
    res.status(401).json({ message: 'Invalid token' });
  }
});

/**
 * UPDATE PROFILE (Name, Phone, etc.)
 */
router.put('/profile', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { name, phone } = req.body;

    let user = await Admin.findById(decoded.id);
    let isEmployee = false;
    if (!user) {
      user = await Employee.findById(decoded.id);
      isEmployee = true;
    }

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (name) user.name = name.trim();
    if (phone !== undefined) user.phone = phone.trim();

    await user.save();

    // Populate for return
    let updatedUser;
    if (isEmployee) {
      updatedUser = await Employee.findById(user._id)
        .select('-password')
        .populate('departments', 'name');
    } else {
      updatedUser = await Admin.findById(user._id)
        .select('-password')
        .populate('departments', 'name');
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        id: updatedUser._id,
        email: updatedUser.email,
        name: updatedUser.name || 'Admin',
        phone: updatedUser.phone || '',
        role: updatedUser.role,
        departments: updatedUser.departments || [],
        permissions: updatedUser.permissions
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * CHANGE PASSWORD
 */
router.put('/change-password', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const admin = await Admin.findById(decoded.id);
    
    if (!admin) {
      return res.status(404).json({ message: 'Admin not found' });
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current password and new password are required' });
    }

    const isCurrentPasswordValid = await admin.comparePassword(currentPassword);
    if (!isCurrentPasswordValid) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ message: 'New password cannot be same as current password' });
    }

    admin.password = newPassword;
    await admin.save();

    res.json({
      success: true,
      message: 'Password changed successfully'
    });

  } catch (error) {
    // console.error('Change password error:', error);
    res.status(500).json({ message: error.message });
  }
});

/**
 * LOGOUT (Track logout timestamp)
 */
router.post('/logout', auth, async (req, res) => {
  try {
    const user = req.admin || req.user;
    const { logId } = req.body || {};

    let updatedLog = null;
    if (logId) {
      updatedLog = await LoginLog.findOneAndUpdate(
        { _id: logId, userId: user._id },
        { logoutAt: new Date(), status: 'logged_out' },
        { new: true }
      );
    }

    if (!updatedLog) {
      updatedLog = await LoginLog.findOneAndUpdate(
        { userId: user._id, status: 'active' },
        { logoutAt: new Date(), status: 'logged_out' },
        { sort: { loginAt: -1 }, new: true }
      );
    }

    createDatabaseBackup('logout').catch(() => {});

    res.json({
      success: true,
      message: 'Logged out successfully',
      data: updatedLog
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * GET CURRENT USER LOGIN/LOGOUT TRACK
 */
router.get('/my-logs', auth, async (req, res) => {
  try {
    const user = req.admin || req.user;
    const logs = await LoginLog.find({ userId: user._id })
      .sort({ loginAt: -1 })
      .limit(10);

    res.json({
      success: true,
      data: logs
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/backup-config', auth, (req, res) => {
  res.json({ success: true, backupDir: getBackupDir(), files: listBackups() });
});

router.put('/backup-config', auth, (req, res) => {
  const updated = setBackupDir(req.body?.backupDir || '');
  res.json({ success: true, backupDir: updated, files: listBackups() });
});

router.post('/backup', auth, async (req, res) => {
  const filePath = await createDatabaseBackup('manual');
  res.json({ success: Boolean(filePath), filePath, backupDir: getBackupDir(), files: listBackups() });
});

module.exports = router;
