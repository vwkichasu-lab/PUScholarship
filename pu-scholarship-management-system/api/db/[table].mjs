import { respond } from '../../api-core.mjs';
export default (req, res) => {
  const table = String(req?.query?.table || '').replace(/[^a-z_]/gi, '');
  return respond(req, res, table ? `/db/${table}` : '/__invalid');
};
