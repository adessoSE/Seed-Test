import type { WorkgroupMember } from './WorkgroupMember.js';

/** Response from workgroup endpoints containing member list and owner */
export interface WorkgroupResponse {
	member: WorkgroupMember[];
	owner: { email: string };
}
