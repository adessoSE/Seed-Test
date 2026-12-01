import { initBackendAndLogger } from './logger-config';
import { ApiService } from './api.service';
import { NGXLogger } from 'ngx-logger';

describe('initBackendAndLogger', () => {
	it('points the server logger at the runtime backend URL after loading backend info', async () => {
		const calls: string[] = [];
		const api = {
			apiServer: 'http://localhost:8080/api/v1',
			initializeBackendInfo: vi.fn(async () => {
				calls.push('init');
				api.apiServer = 'http://prod:9090/api/v1';
			})
		};
		const logger = { partialUpdateConfig: vi.fn(() => calls.push('update')) };

		await initBackendAndLogger(api as unknown as ApiService, logger as unknown as NGXLogger);

		expect(logger.partialUpdateConfig).toHaveBeenCalledWith({ serverLoggingUrl: 'http://prod:9090/api/v1/logs' });
		expect(calls).toEqual(['init', 'update']);
	});
});
