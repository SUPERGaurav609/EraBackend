// middleware/role.js

// ✅ Super Admin only
const superAdminOnly = (req, res, next) => {
  const user = req.admin || req.user;
  if (!user || user.role !== 'super_admin') {
    return res.status(403).json({ message: 'Super admin access only' });
  }
  next();
};

// ✅ Granular & Module Permission Check
// Supports:
// checkEmployeePermission('studentManagement')
// checkEmployeePermission('students.create')
// checkEmployeePermission('fees.pay')
const checkEmployeePermission = (permissionPath) => {
  return (req, res, next) => {
    const user = req.admin || req.user;

    if (!user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (user.role === 'super_admin') {
      return next();
    }

    if (user.role === 'employee') {
      if (!user.permissions) {
        return res.status(403).json({
          message: `Access denied: ${permissionPath} permission required`
        });
      }

      // Check dot notation like 'students.create'
      if (permissionPath.includes('.')) {
        const [moduleKey, actionKey] = permissionPath.split('.');
        const moduleEnabled = user.permissions[moduleKey === 'students' ? 'studentManagement' : 'feeManagement'];
        const actionAllowed = user.permissions[moduleKey]?.[actionKey];

        // If action is explicitly defined, use it. If not defined, fallback to parent module toggle
        const isAllowed = actionAllowed !== undefined ? actionAllowed : moduleEnabled;

        if (!isAllowed) {
          return res.status(403).json({
            message: `Access denied: You do not have permission to ${actionKey} in ${moduleKey}`
          });
        }
      } else {
        // High-level module check like 'studentManagement' or 'feeManagement'
        if (!user.permissions[permissionPath]) {
          return res.status(403).json({
            message: `Access denied: ${permissionPath} permission required`
          });
        }
      }
    }

    next();
  };
};

// ✅ Check permission (backward compatibility)
const checkPermission = (permission) => {
  return (req, res, next) => {
    const user = req.admin || req.user;

    if (!user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (user.role === 'super_admin') {
      return next();
    }

    if (user.role === 'employee') {
      const permissionMap = {
        'student': 'studentManagement',
        'fee': 'feeManagement'
      };

      const actualPermission = permissionMap[permission] || permission;

      if (!user.permissions || !user.permissions[actualPermission]) {
        return res.status(403).json({
          message: `Access denied: ${permission} permission required`
        });
      }
    }

    next();
  };
};

// ✅ Department access check
const checkDepartmentAccess = (departmentField = 'department') => {
  return (req, res, next) => {
    const user = req.admin || req.user;

    if (!user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (user.role === 'super_admin') {
      return next();
    }

    if (user.role === 'employee') {
      const departmentId = req.body[departmentField] ||
        req.params[departmentField] ||
        req.query[departmentField];

      if (!departmentId) {
        return res.status(400).json({ message: 'Department is required' });
      }

      const hasAccess = user.departments && user.departments.some(
        dep => dep._id ? dep._id.toString() === departmentId.toString() :
          dep.toString() === departmentId.toString()
      );

      if (!hasAccess) {
        return res.status(403).json({
          message: 'Access denied for this department'
        });
      }
    }

    next();
  };
};

// ✅ Filter data by department access
const filterByDepartmentAccess = (user, query = {}) => {
  if (!user || user.role === 'super_admin') {
    return query;
  }

  if (user.role === 'employee' && user.departments && user.departments.length > 0) {
    const departmentIds = user.departments.map(dep =>
      dep._id ? dep._id : dep
    );
    query.department = { $in: departmentIds };
  }

  return query;
};

module.exports = {
  superAdminOnly,
  checkEmployeePermission,
  checkPermission,
  checkDepartmentAccess,
  filterByDepartmentAccess
};