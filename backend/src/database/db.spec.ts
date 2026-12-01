import { describe, it, expect, vi } from 'vitest';

vi.mock('./DbConnector.js', () => ({ getConnection: () => 'sharedDb' }));

import { getDatabaseName, dbFor } from './db.js';

describe('getDatabaseName', () => {
	it.each([
		['mongodb://u:p@host:27017/?replicaSet=rs0', 'Seed'],
		['mongodb://host:27017', 'Seed'],
		['mongodb://host:27017/Custom?x=1', 'Custom'],
		['mongodb+srv://u:p@cluster.example.net/tenant_a', 'tenant_a'],
		['mongodb://h1:1,h2:2/multi?replicaSet=r', 'multi']
	])('%s -> %s', (uri, expected) => {
		expect(getDatabaseName(uri)).toBe(expected);
	});

	it('defaults to Seed when there is no URI', () => {
		expect(getDatabaseName('')).toBe('Seed');
	});
});

describe('dbFor', () => {
	it('uses the shared connection without a client', () => {
		expect(dbFor()).toBe('sharedDb');
	});

	it('uses the client with the URI database name', () => {
		const db = vi.fn().mockReturnValue('clientDb');
		expect(dbFor({ db } as never)).toBe('clientDb');
		expect(db).toHaveBeenCalledWith(getDatabaseName());
	});
});
