import { HttpError, forbidden } from './lib.js';

/** Allow only signed-in users with one of these roles, who have already replaced their temporary password. */
export const requireRole = (...roles) => async (c, next) => {
  const u = c.get('user');
  if (!u) throw new HttpError(401, 'unauthorized');
  if (!roles.includes(u.role)) throw forbidden();
  if (u.must_change_password) throw forbidden('password_change_required');
  await next();
};
