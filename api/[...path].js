import { handleApiRequest } from '../backend/router.js';

export default async function handler(req, res) {
  await handleApiRequest(req, res);
}
