import { respond } from '../../../api-core.mjs';
export default (req, res) => {
  const table = String(req?.query?.table || '').replace(/[^a-z_]/gi, '');
  const id = String(req?.query?.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return respond(req, res, table && id ? `/db/${table}/${id}` : '/__invalid');
};
