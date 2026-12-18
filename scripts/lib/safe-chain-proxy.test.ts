import { afterEach, describe, expect, it, vi } from 'vitest'
import { safe_chain_proxy } from './safe-chain-proxy'

// What safe-chain's `pnpm` function hands its child while the registry proxy runs.
const SAFE_CHAIN_PROXY = 'http://127.0.0.1:52123'
const SAFE_CHAIN_CA = '/home/someone/.safe-chain/ca-bundle.pem'

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('safe_chain_proxy.without_safe_chain_proxy', () => {
	it("drops safe-chain's proxy and CA bundle and keeps the rest", () => {
		const environment = {
			HTTPS_PROXY: SAFE_CHAIN_PROXY,
			GLOBAL_AGENT_HTTP_PROXY: SAFE_CHAIN_PROXY,
			NODE_EXTRA_CA_CERTS: SAFE_CHAIN_CA,
			PATH: '/usr/bin',
		}

		expect(safe_chain_proxy.without_safe_chain_proxy(environment)).toEqual({ PATH: '/usr/bin' })
	})

	it("keeps a proxy of the person's own, which safe-chain's twin variable does not mark", () => {
		const environment = { HTTPS_PROXY: 'http://proxy.example:8080', NODE_EXTRA_CA_CERTS: '/ca.pem' }

		expect(safe_chain_proxy.without_safe_chain_proxy(environment)).toEqual(environment)
	})
})

describe('safe_chain_proxy.direct_environment', () => {
	it('hands the process environment without the proxy and stops execa merging it back', () => {
		vi.stubEnv('HTTPS_PROXY', SAFE_CHAIN_PROXY)
		vi.stubEnv('GLOBAL_AGENT_HTTP_PROXY', SAFE_CHAIN_PROXY)

		const options = safe_chain_proxy.direct_environment()

		expect(options.extendEnv).toBe(false)
		expect(options.env).not.toHaveProperty('HTTPS_PROXY')
		expect(options.env).not.toHaveProperty('GLOBAL_AGENT_HTTP_PROXY')
	})
})
