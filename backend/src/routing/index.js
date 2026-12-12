import { getCandidateRoutes as getStubRoutes } from './providers/stub.js';
import { getCandidateRoutes as getOsrmRoutes } from './providers/osrm.js';

export async function getCandidateRoutes(origin, destination, options = {}) {
  const provider = (options.provider || process.env.ROUTING_PROVIDER || 'stub').toLowerCase();
  if (provider === 'osrm') {
    return getOsrmRoutes(origin, destination, options);
  }
  const routes = await getStubRoutes(origin, destination);
  return { provider: 'stub', syntheticData: true, warning: null, routes };
}
