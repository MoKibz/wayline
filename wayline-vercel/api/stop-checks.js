import { handleTfL } from '../server/tfl.js';

export default { fetch: (request) => handleTfL(request, '/api/stop-checks') };
