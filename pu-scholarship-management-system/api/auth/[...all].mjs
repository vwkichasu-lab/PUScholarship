import { respond } from '../../api-core.mjs';

// One function for every /api/auth/<action> route (Hobby plan caps functions).
// /api/auth/login, /auth/me, /auth/change-password, /auth/logout, /auth/forgot, /auth/reset
export default (req, res) => {
  let pathname = '';
  try {
    pathname = new URL(String(req?.url || '/'), 'http://localhost').pathname;
  } catch {}
  const m = pathname.match(/(?:\/api)?\/auth\/([^/?#]+)/);
  return respond(req, res, m ? `/auth/${m[1]}` : '/auth');
};
