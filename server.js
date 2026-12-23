require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const { initSocket } = require('./socket');

const app = express();
const server = http.createServer(app);

// DB connect
connectDB();

// Initialize Socket.io
initSocket(server);

app.use(cors({
  origin: ['http://localhost:5000', 'https://feemanagement-frontend.vercel.app', 'http://localhost:5173', 'http://localhost:5174', 'http://localhost:3000', 'https://feemanagment-full-frontend-backup.onrender.com'],
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Test route
app.get('/test', (req, res) => {
  res.json({ message: 'Server working!' });
});

// Employees POST route
app.post('/api/employees', async (req, res) => {
  try {
    const Employee = require('./models/Employee');
    const { name, email, password, departments, accessPermissions, detailedPermissions } = req.body;

    const hasStudentMgmt = accessPermissions?.includes('students') || detailedPermissions?.studentManagement || false;
    const hasFeeMgmt = accessPermissions?.includes('fees') || detailedPermissions?.feeManagement || false;

    const permissions = {
      studentManagement: hasStudentMgmt,
      feeManagement: hasFeeMgmt,
      students: {
        view: detailedPermissions?.students?.view ?? hasStudentMgmt,
        create: detailedPermissions?.students?.create ?? false,
        edit: detailedPermissions?.students?.edit ?? false,
        import: detailedPermissions?.students?.import ?? false,
        delete: detailedPermissions?.students?.delete ?? false
      },
      fees: {
        view: detailedPermissions?.fees?.view ?? hasFeeMgmt,
        pay: detailedPermissions?.fees?.pay ?? false,
        print: detailedPermissions?.fees?.print ?? false,
        create: detailedPermissions?.fees?.create ?? false,
        edit: detailedPermissions?.fees?.edit ?? false,
        delete: detailedPermissions?.fees?.delete ?? false
      }
    };

    const employee = new Employee({
      name,
      email,
      password,
      departments: departments || [],
      permissions
    });

    await employee.save();

    res.status(201).json({
      success: true,
      message: 'Employee created successfully',
      data: { name, email, permissions }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to create employee',
      error: error.message
    });
  }
});

// Employees GET route
app.get('/api/employees', async (req, res) => {
  try {
    const Employee = require('./models/Employee');
    const employees = await Employee.find({ isActive: true })
      .populate('departments', 'name')
      .select('-password');

    res.json({
      success: true,
      data: employees
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch employees',
      error: error.message
    });
  }
});

// Employees PUT route
app.put('/api/employees/:id', async (req, res) => {
  try {
    const Employee = require('./models/Employee');
    const { id } = req.params;
    const { name, email, departments, permissions, password } = req.body;

    const hasStudentMgmt = permissions?.studentManagement || false;
    const hasFeeMgmt = permissions?.feeManagement || false;

    const updatedPermissions = {
      studentManagement: hasStudentMgmt,
      feeManagement: hasFeeMgmt,
      students: {
        view: permissions?.students?.view ?? hasStudentMgmt,
        create: permissions?.students?.create ?? false,
        edit: permissions?.students?.edit ?? false,
        import: permissions?.students?.import ?? false,
        delete: permissions?.students?.delete ?? false
      },
      fees: {
        view: permissions?.fees?.view ?? hasFeeMgmt,
        pay: permissions?.fees?.pay ?? false,
        print: permissions?.fees?.print ?? false,
        create: permissions?.fees?.create ?? false,
        edit: permissions?.fees?.edit ?? false,
        delete: permissions?.fees?.delete ?? false
      }
    };

    const updateFields = {
      name,
      email,
      departments,
      permissions: updatedPermissions
    };

    if (password && password.trim()) {
      const bcrypt = require('bcryptjs');
      updateFields.password = await bcrypt.hash(password, 10);
    }

    const employee = await Employee.findByIdAndUpdate(
      id,
      updateFields,
      { new: true, runValidators: true }
    ).populate('departments', 'name').select('-password');

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found'
      });
    }

    res.json({
      success: true,
      message: 'Employee updated successfully',
      data: employee
    });
  } catch (error) {
    // console.error('Error updating employee:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update employee',
      error: error.message
    });
  }
});

// All other routes
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const studentRoutes = require('./routes/students');
const feeRoutes = require('./routes/fees');
const notificationRoutes = require('./routes/notifications');
const departmentRoutes = require('./routes/departments');
const specialityRoutes = require('./routes/specialities');

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/fees', feeRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/specialities', specialityRoutes);

// 404 handler
// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));

// Handle API 404s
app.use('/api', (req, res) => {
  res.status(404).json({ message: `Cannot ${req.method} ${req.originalUrl}` });
});

// Serve index.html for all other routes (SPA client-side routing)
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
