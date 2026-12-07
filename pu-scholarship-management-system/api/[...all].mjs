import { respond } from '../api-core.mjs';
// Fallback for any other single-segment /api path.
export default (req, res) => respond(req, res, null);
