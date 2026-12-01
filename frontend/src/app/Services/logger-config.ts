import { NGXLogger } from 'ngx-logger';
import { ApiService } from './api.service';

/**
 * APP_INITIALIZER body: loads the runtime backend info, then points the server logger at that backend.
 * WHY: LoggerModule.forRoot runs at module load, before /backendInfo is known; in a deployment with a
 * different API host the error logs would otherwise go to the localhost default.
 * @param apiService - resolves `apiServer` from /backendInfo (or its default on failure)
 * @param logger - ngx-logger instance whose `serverLoggingUrl` is updated
 * Side effects: mutates the logger config.
 */
export async function initBackendAndLogger(apiService: ApiService, logger: NGXLogger): Promise<void> {
	await apiService.initializeBackendInfo();
	logger.partialUpdateConfig({ serverLoggingUrl: apiService.apiServer + '/logs' });
}
