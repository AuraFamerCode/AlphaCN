'use strict';

const ROLES = Object.freeze({
  ADMIN: 'admin',
  CREATOR: 'creator',
  BUYER: 'buyer',
});

const ROLE_VALUES = Object.freeze(Object.values(ROLES));

function isRole(value) {
  return typeof value === 'string' && ROLE_VALUES.includes(value);
}

function requireRole(...allowedRoles) {
  if (!allowedRoles.length || allowedRoles.some((role) => !ROLE_VALUES.includes(role))) {
    throw new TypeError('requireRole needs one or more recognized roles.');
  }

  return function roleAuthorization(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}

module.exports = { ROLES, ROLE_VALUES, isRole, requireRole };
