'use strict';

/**
 * Departments, employees (staff) and role presets.
 *   GET    /v1/admin/me/access            → my role + permissions (used by the panel to build the menu)
 *   GET    /v1/admin/roles                → role presets with their permissions (for hints in the UI)
 *   CRUD   /v1/admin/departments
 *   CRUD   /v1/admin/staff
 */
const express = require('express');
const Joi = require('joi');
const bcrypt = require('bcrypt');
const authService = require('../auth/auth.service');
const User = require('../user/user.model');
const Department = require('./department.model');
const { joiValidate } = require('../../helpers/apiValidation.helper');
const { MODULES, ACTIONS, ROLES, STAFF_ROLES, permissionsFor } = require('../../config/permissions');

const router = express.Router();
const base = '/v1/admin';
const ok = (res, data, msg = 'OK', code = 200) => responseHandler.success(res, data, msg, code);
const fail = (res, e, code = 400) => responseHandler.error(res, e, e.message || 'Failed', code);

const phone = Joi.string().pattern(/^[6-9]\d{9}$/).messages({ 'string.pattern.base': 'Enter a valid 10-digit Indian mobile number' });
const staffRole = Joi.string().valid(...STAFF_ROLES);
const publicStaff = (u) => ({
  _id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role,
  roleLabel: ROLES[u.role]?.label || u.role, designation: u.designation || '',
  department: u.department && u.department._id ? { _id: u.department._id, name: u.department.name } : u.department || null,
  isActive: u.isActive, lastLogin: u.lastLogin, createdAt: u.createdAt,
});

// ---- who am I / role presets
router.get(base + '/me/access', authService.isAuthenticated({}), (req, res) => {
  const u = req.user;
  return ok(res, { role: u.role, roleLabel: ROLES[u.role]?.label || u.role, name: u.name, permissions: permissionsFor(u.role) });
});

router.get(base + '/roles', authService.isAuthenticated({ permission: 'staff:read' }), (req, res) => {
  ok(res, {
    modules: MODULES,
    actions: ACTIONS,
    roles: STAFF_ROLES.map((r) => ({ role: r, label: ROLES[r].label, description: ROLES[r].description, permissions: permissionsFor(r) })),
  });
});

// ---- departments
router.get(base + '/departments', authService.isAuthenticated({ permission: 'staff:read' }), async (req, res) => {
  try {
    const deps = await Department.find().sort({ name: 1 }).lean();
    const counts = await User.aggregate([{ $match: { department: { $ne: null } } }, { $group: { _id: '$department', n: { $sum: 1 } } }]);
    const map = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
    ok(res, deps.map((d) => ({ ...d, employees: map[String(d._id)] || 0 })));
  } catch (e) { fail(res, e); }
});

const depBody = { body: Joi.object({ name: Joi.string().trim().min(2).max(80).required(), description: Joi.string().trim().max(300).allow('', null), isActive: Joi.boolean() }) };

router.post(base + '/departments', joiValidate(depBody), authService.isAuthenticated({ permission: 'staff:write' }), async (req, res) => {
  try {
    const d = await Department.create({ ...req.body, createdBy: req.user._id });
    ok(res, d, 'Department created', 201);
  } catch (e) { fail(res, e.code === 11000 ? new Error('A department with this name already exists') : e); }
});

router.put(base + '/departments/:id', joiValidate(depBody), authService.isAuthenticated({ permission: 'staff:edit' }), async (req, res) => {
  try {
    const d = await Department.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    if (!d) throw new Error('Department not found');
    ok(res, d, 'Department updated');
  } catch (e) { fail(res, e.code === 11000 ? new Error('A department with this name already exists') : e); }
});

router.delete(base + '/departments/:id', authService.isAuthenticated({ permission: 'staff:edit' }), async (req, res) => {
  try {
    const n = await User.countDocuments({ department: req.params.id });
    if (n) throw new Error(`Move or remove the ${n} employee(s) in this department first`);
    await Department.findByIdAndDelete(req.params.id);
    ok(res, { deleted: true }, 'Department deleted');
  } catch (e) { fail(res, e); }
});

// ---- staff
router.get(base + '/staff', authService.isAuthenticated({ permission: 'staff:read' }), async (req, res) => {
  try {
    const { department, role, search } = req.query;
    const q = { role: { $in: STAFF_ROLES } };
    if (department) q.department = department;
    if (role && STAFF_ROLES.includes(role)) q.role = role;
    if (search) { const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); q.$or = [{ name: rx }, { email: rx }, { phone: rx }]; }
    const users = await User.find(q).populate('department', 'name').sort({ createdAt: -1 });
    ok(res, users.map(publicStaff));
  } catch (e) { fail(res, e); }
});

const createStaff = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    email: Joi.string().email().required(),
    phone: phone.required(),
    password: Joi.string().min(8).max(64).required(),
    role: staffRole.required(),
    department: Joi.string().hex().length(24).allow('', null),
    designation: Joi.string().trim().max(80).allow('', null),
  }),
};
const updateStaff = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80),
    phone,
    password: Joi.string().min(8).max(64).allow('', null),
    role: staffRole,
    department: Joi.string().hex().length(24).allow('', null),
    designation: Joi.string().trim().max(80).allow('', null),
    isActive: Joi.boolean(),
  }),
};

router.post(base + '/staff', joiValidate(createStaff), authService.isAuthenticated({ permission: 'staff:write' }), async (req, res) => {
  try {
    const { name, email, phone: ph, password, role, department, designation } = req.body;
    if (role === 'Super Admin' && req.user.role !== 'Super Admin') throw new Error('Only a Super Admin can create another Super Admin');
    if (await User.findOne({ $or: [{ email: email.toLowerCase() }, { phone: ph }] })) throw new Error('An account with this email or phone already exists');
    if (department && !(await Department.exists({ _id: department }))) throw new Error('Department not found');
    const user = await User.create({
      name, email: email.toLowerCase(), phone: ph, role, designation: designation || undefined,
      department: department || undefined, hashedPassword: await bcrypt.hash(password, 10),
      isActive: true, isEmailVerified: true, createdBy: req.user._id,
    });
    await user.populate('department', 'name');
    ok(res, publicStaff(user), 'Employee created', 201);
  } catch (e) { fail(res, e); }
});

router.put(base + '/staff/:id', joiValidate(updateStaff), authService.isAuthenticated({ permission: 'staff:edit' }), async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target || !STAFF_ROLES.includes(target.role)) throw new Error('Employee not found');
    const { password, department, ...rest } = req.body;
    if (String(target._id) === String(req.user._id) && (rest.isActive === false || (rest.role && rest.role !== target.role))) {
      throw new Error('You cannot deactivate yourself or change your own role');
    }
    if ((rest.role === 'Super Admin' || target.role === 'Super Admin') && req.user.role !== 'Super Admin') throw new Error('Only a Super Admin can change a Super Admin');
    if (department) { if (!(await Department.exists({ _id: department }))) throw new Error('Department not found'); target.department = department; }
    else if (department === '' || department === null) target.department = undefined;
    Object.assign(target, rest);
    if (password) target.hashedPassword = await bcrypt.hash(password, 10);
    await target.save();
    await target.populate('department', 'name');
    ok(res, publicStaff(target), 'Employee updated');
  } catch (e) { fail(res, e); }
});

module.exports = router;
