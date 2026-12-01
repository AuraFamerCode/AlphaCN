'use strict';

const ROLES = Object.freeze({
  ADMIN: 'admin',
  USER: 'user',
});

function requireRole(...allowedRoles) {
  if (!allowedRoles.length || allowedRoles.some((role) => !Object.values(ROLES).includes(role))) {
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

module.exports = { ROLES, requireRole };
