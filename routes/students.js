const express = require('express');
const Student = require('../models/Student');
const Department = require('../models/Department');
const Fee = require('../models/Fee');
const auth = require('../middleware/auth');
const { checkEmployeePermission } = require('../middleware/role');
const router = express.Router();

// Get all active students (only admin added)
router.get('/show-students', auth, checkEmployeePermission('students.view'), async (req, res) => {
  try {
    // Disable caching
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');

    let query = { isActive: true };

    // If user is employee, filter by their departments
    if (req.user.role === 'employee') {
      const employeeDepartmentIds = req.user.departments.map(dept => dept._id || dept);
      query.department = { $in: employeeDepartmentIds };
    }

    const students = await Student.find(query)
      .populate({
        path: 'addedBy',
        select: 'email'
      })
      .populate({
        path: 'department',
        select: 'name description',
        model: 'Department'
      })
      .sort({ createdAt: -1 });

    // Transform data - only handle null references, no hardcoded values
    const transformedStudents = students.map(student => {
      const studentObj = student.toObject();

      // Only set fallback if department is null/undefined
      if (!studentObj.department) {
        studentObj.department = null;
      }

      return studentObj;
    });

    res.json({
      message: `Found ${students.length} active students`,
      count: students.length,
      data: transformedStudents,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      message: 'Failed to fetch students',
      error: error.message
    });
  }
});

// Fee-only employees can select a student while managing fees without access to student management.
router.get('/fee-options', auth, checkEmployeePermission('fees.view'), async (req, res) => {
  try {
    const user = req.admin || req.user;
    let query = { isActive: true };
    if (user.role === 'employee') {
      const departmentIds = user.departments.map(dept => dept._id || dept);
      query.department = { $in: departmentIds };
    }
    const students = await Student.find(query)
      .select('name rollNumber department class email phone totalFee tuitionFee hostelFee securityFee acCharge miscellaneousFee createdAt')
      .populate('department', 'name')
      .sort({ name: 1 });
    res.json({ data: students });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch fee student options', error: error.message });
  }
});

// Get single student by ID
router.get('/:id', auth, checkEmployeePermission('students.view'), async (req, res) => {
  try {
    const user = req.admin || req.user;
    const student = await Student.findById(req.params.id)
      .populate({
        path: 'addedBy',
        select: 'email'
      })
      .populate({
        path: 'department',
        select: 'name description',
        model: 'Department'
      });

    if (!student) {
      return res.status(404).json({
        message: 'Student not found with the provided ID',
        studentId: req.params.id
      });
    }

    if (user.role === 'employee') {
      const hasDepartmentAccess = user.departments.some(dep =>
        String(dep._id || dep) === String(student.department?._id || student.department)
      );
      if (!hasDepartmentAccess) {
        return res.status(403).json({ message: 'Access denied for this student department' });
      }
    }

    res.json({
      message: 'Student details retrieved successfully',
      data: student
    });
  } catch (error) {
    res.status(500).json({
      message: 'Failed to fetch student details',
      error: error.message
    });
  }
});

// Add student (admin only)
router.post('/add-student', auth, checkEmployeePermission('students.create'), async (req, res) => {
  try {
    const studentData = {
      ...req.body,
      addedBy: req.admin.id
    };
    const student = new Student(studentData);
    await student.save();
    await student.populate('addedBy', 'email');
    res.status(201).json({
      message: `Student '${student.name}' added successfully`,
      success: true,
      data: student
    });
  } catch (error) {
    if (error.code === 11000) {
      const field = Object.keys(error.keyValue)[0];
      res.status(400).json({
        message: `Student with this ${field} already exists`,
        error: `Duplicate ${field}: ${error.keyValue[field]}`
      });
    } else {
      res.status(400).json({
        message: 'Failed to add student',
        error: error.message
      });
    }
  }
});

// Update student (admin only)
router.put('/:id', auth, checkEmployeePermission('students.edit'), async (req, res) => {
  try {
    const student = await Student.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    ).populate('addedBy', 'email');
    if (!student) {
      return res.status(404).json({
        message: 'Student not found for update',
        studentId: req.params.id
      });
    }
    res.json({
      message: `Student '${student.name}' updated successfully`,
      success: true,
      data: student
    });
  } catch (error) {
    res.status(400).json({
      message: 'Failed to update student',
      error: error.message
    });
  }
});

// Get student fee details
router.get('/:id/fees', auth, checkEmployeePermission('fees.view'), async (req, res) => {
  try {
    const Fee = require('../models/Fee');
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({
        message: 'Student not found',
        studentId: req.params.id
      });
    }
    const user = req.admin || req.user;
    if (user.role === 'employee') {
      const canSeeStudentDetails = user.permissions?.studentManagement && user.permissions?.students?.view !== false;
      const hasDepartmentAccess = user.departments.some(dep =>
        String(dep._id || dep) === String(student.department)
      );
      if (!canSeeStudentDetails || !hasDepartmentAccess) {
        return res.status(403).json({ message: 'Access denied to this student fee record' });
      }
    }

    const fees = await Fee.find({ studentId: req.params.id })
      .populate('addedBy', 'email')
      .sort({ createdAt: -1 });

    res.json({
      message: `Found ${fees.length} fee records for ${student.name}`,
      student: {
        id: student._id,
        name: student.name,
        rollNumber: student.rollNumber,
        class: student.class
      },
      fees: fees
    });
  } catch (error) {
    res.status(500).json({
      message: 'Failed to fetch student fees',
      error: error.message
    });
  }
});

// Delete student (admin only)
router.delete('/:id', auth, checkEmployeePermission('students.delete'), async (req, res) => {
  try {
    const student = await Student.findByIdAndDelete(req.params.id);
    if (!student) {
      return res.status(404).json({
        message: 'Student not found for deletion',
        studentId: req.params.id
      });
    }
    res.json({
      message: `Student '${student.name}' deleted successfully`,
      success: true,
      deletedStudent: {
        id: student._id,
        name: student.name,
        rollNumber: student.rollNumber
      }
    });
  } catch (error) {
    res.status(500).json({
      message: 'Failed to delete student',
      error: error.message
    });
  }
});


// Import students from Excel
router.post('/import-excel', auth, checkEmployeePermission('students.import'), async (req, res) => {
  try {
    const { students } = req.body;
    const results = {
      failed: 0,
      errors: [],
      updated: 0,
      created: 0,
      skipped: 0,
      firstSkippedRowKeys: null
    };

    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ message: 'No student data provided' });
    }

    // Pre-fetch all departments
    const departments = await Department.find({});

    const departmentMap = {}; // Name -> ID
    departments.forEach(d => {
      departmentMap[d.name?.toLowerCase().trim()] = d._id;
    });

    // --- GLOBAL CONTEXT SCAN ---
    // Scan all cells in the first 50 rows to find ANY mention of a department
    // This handles cases where the Dept name is in a title like "B.SC NURSING BATCH..."
    let globalDeptId = null;

    for (const row of students.slice(0, 50)) {
      for (const val of Object.values(row)) {
        if (!val) continue;
        const str = val.toString().toLowerCase();

        // Look for dept match in this string
        for (const [name, id] of Object.entries(departmentMap)) {
          if (str.includes(name) && name.length > 3) {
            globalDeptId = id;
          }
        }
      }
    }
    console.log(`Global Detection - Dept: ${globalDeptId}`);
    // ---------------------------

    // Get Admin ID from req.user/req.admin (auth middleware sets req.user or req.admin)
    // Based on 'add-student' route using req.admin.id, try that or req.user.id
    // middleware/auth.js usually sets req.user. Checking other routes... 
    // router.get('/show-students') uses req.user.role. 
    // router.post('/add-student') uses req.admin.id. 
    // I'll check what `auth` middleware does, but safely fallback.
    const addedBy = req.admin?.id || req.user?.id || req.user?._id;

    // Helper to find value by fuzzy key match (Aggressive & Prioritized)
    const getValue = (row, key) => {
      const target = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      const keys = Object.keys(row);

      // 1. Exact Match (normalized)
      let foundKey = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target);
      if (foundKey) {
        console.log(`Found exact match for '${key}': '${foundKey}'`);
        return row[foundKey];
      }

      // 2. Starts With (e.g. "Department Name" starts with "department")
      foundKey = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(target));
      if (foundKey) {
        console.log(`Found startsWith match for '${key}': '${foundKey}'`);
        return row[foundKey];
      }

      // 3. Contains (e.g. "Student Name" contains "name")
      foundKey = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '').includes(target));
      if (foundKey) {
        console.log(`Found contains match for '${key}': '${foundKey}'`);
        return row[foundKey];
      }

      console.log(`No match found for '${key}' among keys: ${keys.join(', ')}`);
      return undefined;
    };

    const parseDate = (dateVal) => {
      if (!dateVal) return undefined;
      // If it's already a Date object
      if (dateVal instanceof Date) return dateVal;
      // If it's a string
      if (typeof dateVal === 'string') {
        // Try standard ISO
        let d = new Date(dateVal);
        if (!isNaN(d.getTime())) return d;

        // Try DD/MM/YYYY
        const parts = dateVal.split(/[-/]/);
        if (parts.length === 3) {
          // Assume DD/MM/YYYY if first part > 12 or based on locale? 
          // Safest is to stick to ISO, but let's try to be helpful.
          // If input is "15/01/2023", Date("15/01/2023") is invalid or US-centric.
          // Let's manually parse DD/MM/YYYY
          return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
        }
      }
      return new Date(dateVal); // Number case (though cellDates:true handles this) or other
    };

    console.log(`Starting bulk import for ${students.length} students.`);
    if (students.length > 0) {
      console.log('Sample row:', JSON.stringify(students[0], null, 2));
    }

    for (const row of students) {
      // Fuzzy get Roll Number
      let rollNumberVal = getValue(row, 'Roll Number') ||
        getValue(row, 'Roll No') ||
        getValue(row, 'RollNumber') ||
        getValue(row, 'Roll') ||
        getValue(row, 'Id') ||
        getValue(row, 'Enrollment') ||
        getValue(row, 'Enrolment') ||
        getValue(row, 'Reg No') ||
        getValue(row, 'Registration') ||
        getValue(row, 'Admission No') ||
        getValue(row, 'Scholar No') ||
        getValue(row, 'SNo') ||
        getValue(row, 'S.No.') ||
        getValue(row, 'S.No');

      // FINAL FALLBACK: If no identified roll column, take the first column that has a value
      if (!rollNumberVal) {
        const firstKey = Object.keys(row)[0];
        if (firstKey && row[firstKey]) {
          rollNumberVal = row[firstKey];
        }
      }

      // Skip empty rows or rows that look like totals
      if (!rollNumberVal || rollNumberVal.toString().toLowerCase().includes('total')) {
        if (results.skipped === 0) {
          results.firstSkippedRowKeys = Object.keys(row);
        }
        results.skipped++;
        continue;
      }

      try {
        // Validate & Resolve Department (be very flexible with column names)
        let deptId = null;
        let deptVal = getValue(row, 'Department') || getValue(row, 'Course') || getValue(row, 'Branch') || getValue(row, 'Class') || getValue(row, 'Stream') || getValue(row, 'Batch');

        if (deptVal) {
          const deptName = deptVal.toString().trim().toLowerCase();
          deptId = departmentMap[deptName];
          // If not found by exact name, try partial match
          if (!deptId) {
            const partialMatch = Object.keys(departmentMap).find(k => deptName.includes(k) || k.includes(deptName));
            if (partialMatch) deptId = departmentMap[partialMatch];
          }
          // Auto-create department if named in Excel but not yet in DB
          if (!deptId && deptName) {
            const cleanDeptName = deptVal.toString().trim();
            const createdDept = await Department.create({ name: cleanDeptName });
            deptId = createdDept._id;
            departmentMap[deptName] = deptId;
            departments.push(createdDept);
          }
        }

        // Find existing student
        const rollNum = rollNumberVal.toString();
        let student = await Student.findOne({ rollNumber: rollNum });

        const nameVal = getValue(row, 'Name');
        const phoneVal = getValue(row, 'Phone');
        const emailVal = getValue(row, 'Email');
        const yearVal = getValue(row, 'Year') || getValue(row, 'Years');
        const addressVal = getValue(row, 'Address');
        const totalFeeVal = getValue(row, 'Total Fee') || getValue(row, 'Fee Due') || getValue(row, 'TotalDue') || getValue(row, 'Fixed Fee');

        const parentNameVal = getValue(row, 'Parent Name') || getValue(row, 'Father Name') || getValue(row, 'Guardian');
        const parentPhoneVal = getValue(row, 'Parent Phone');
        const admissionDateVal = getValue(row, 'Admission Date');
        const dobVal = getValue(row, 'Date of Birth');
        const sectionVal = getValue(row, 'Section');
        const feeTypeVal = getValue(row, 'Fee Type');

        const tuitionFeeVal = getValue(row, 'Tuition Fee');
        const hostelFeeVal = getValue(row, 'Hostel Fee');
        const securityFeeVal = getValue(row, 'Security Fee');
        const miscFeeVal = getValue(row, 'Miscellaneous Fee');
        const acChargeVal = getValue(row, 'AC Charge');
        const paidFeeVal = getValue(row, 'Paid Fee') || getValue(row, 'Paid Amount') || getValue(row, 'PaidFee');

        let savedStudent = null;

        if (student) {
          // UPDATE
          if (nameVal) student.name = nameVal;
          if (phoneVal) student.phone = phoneVal.toString();
          if (emailVal) student.email = emailVal;
          if (yearVal) student.year = yearVal.toString();
          if (addressVal) student.address = addressVal;
          if (totalFeeVal !== undefined && totalFeeVal !== '') student.totalFee = Number(totalFeeVal);

          if (deptId) student.department = deptId;

          // Update extra fields
          if (parentNameVal) student.parentName = parentNameVal;
          if (parentPhoneVal) student.parentPhone = parentPhoneVal.toString();
          if (admissionDateVal) student.admissionDate = parseDate(admissionDateVal);
          if (dobVal) student.dateOfBirth = parseDate(dobVal);
          if (sectionVal) student.section = sectionVal;
          if (feeTypeVal) student.feeType = feeTypeVal;

          // Fee Breakdowns
          if (tuitionFeeVal !== undefined) student.tuitionFee = Number(tuitionFeeVal);
          if (hostelFeeVal !== undefined) student.hostelFee = Number(hostelFeeVal);
          if (securityFeeVal !== undefined) student.securityFee = Number(securityFeeVal);
          if (miscFeeVal !== undefined) student.miscellaneousFee = Number(miscFeeVal);
          if (acChargeVal !== undefined) student.acCharge = Number(acChargeVal);

          await student.save();
          savedStudent = student;
          results.updated++;
        } else {
          // INSERT
          // 1. Row-level Dept -> 2. Global Context Dept -> 3. Database Fallback
          if (!deptId) deptId = globalDeptId;
          if (!deptId && departments.length > 0) {
            deptId = departments[0]._id;
          }

          if (!deptId) throw new Error('Department not found. Please ensure at least one department exists in the system or is named in the Excel.');

          const newStudent = new Student({
            name: nameVal || `Student ${rollNum}`,
            rollNumber: rollNum,
            phone: (phoneVal || parentPhoneVal || '0000000000').toString(),
            email: emailVal || '',
            year: yearVal ? yearVal.toString() : '',
            address: addressVal || '',
            totalFee: Number(totalFeeVal) || 0,
            department: deptId,
            parentName: parentNameVal || 'Not Provided',
            parentPhone: (parentPhoneVal || '0000000000').toString(),
            admissionDate: parseDate(admissionDateVal) || new Date(),
            feeType: feeTypeVal || 'Annual',
            addedBy: addedBy,
            isActive: true,

            // Optional
            dateOfBirth: dobVal ? parseDate(dobVal) : undefined,
            section: sectionVal || '',
            tuitionFee: Number(tuitionFeeVal) || 0,
            hostelFee: Number(hostelFeeVal) || 0,
            securityFee: Number(securityFeeVal) || 0,
            miscellaneousFee: Number(miscFeeVal) || 0,
            acCharge: Number(acChargeVal) || 0,
          });

          await newStudent.save();
          savedStudent = newStudent;
          results.created++;
        }

        // Sync paid fee from Excel if provided
        const targetPaid = Number(paidFeeVal);
        if (savedStudent && paidFeeVal !== undefined && paidFeeVal !== '' && !isNaN(targetPaid) && targetPaid > 0) {
          const existingPaidFees = await Fee.find({ studentId: savedStudent._id, status: 'paid' });
          const existingPaid = existingPaidFees.reduce((sum, f) => sum + Number(f.paidAmount || f.amount || 0), 0);
          const diff = targetPaid - existingPaid;

          if (diff > 0) {
            await Fee.create({
              studentId: savedStudent._id,
              feeType: 'Total fee',
              amount: diff,
              paidAmount: diff,
              status: 'paid',
              dueDate: savedStudent.admissionDate || new Date(),
              paidDate: savedStudent.admissionDate || new Date(),
              paymentMethod: 'Cash',
              description: 'Imported from Excel',
              addedBy: addedBy
            });
          }
        }

      } catch (err) {
        results.failed++;
        results.errors.push({
          rollNumber: rollNumberVal || 'Unknown',
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      message: `Import complete. Created: ${results.created}, Updated: ${results.updated}, Failed: ${results.failed}, Skipped: ${results.skipped}`,
      results
    });

  } catch (error) {
    console.error('Import error:', error);
    res.status(500).json({ message: 'Import failed', error: error.message });
  }
});

module.exports = router;
