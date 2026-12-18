// What safe-chain hands the package manager it wraps when its registry proxy runs
// (`@aikidosec/safe-chain` `src/registryProxy/registryProxy.js` → getSafeChainProxyEnvironmentVariables):
// the loopback proxy, twice, and its MITM CA bundle. A command typed in a shell with safe-chain's
// `pnpm` function runs under that proxy, so every child inherits it. Two kinds of child must leave it:
// pnpm 12's browser web-auth poll never finishes through it (`ERR_PNPM_WEBAUTH_TIMEOUT`), and its
// minimum-package-age filter hides a version published minutes ago, so a registry read through it
// takes a just-published package for unpublished (seen 2026-12-18). The same value in both proxy
// variables is safe-chain's mark; a proxy of the person's own is left alone.
const SAFE_CHAIN_KEYS = new Set(['HTTPS_PROXY', 'GLOBAL_AGENT_HTTP_PROXY', 'NODE_EXTRA_CA_CERTS'])

function without_safe_chain_proxy(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	const proxy = environment['HTTPS_PROXY']

	if (proxy === undefined || proxy !== environment['GLOBAL_AGENT_HTTP_PROXY']) return environment

	return Object.fromEntries(
		Object.entries(environment).filter(([key]) => !SAFE_CHAIN_KEYS.has(key)),
	)
}

// The execa options of a child that must bypass the proxy: `extendEnv: false`, or execa would merge
// the removed variables back.
function direct_environment(): { env: NodeJS.ProcessEnv; extendEnv: false } {
	return { env: without_safe_chain_proxy(process.env), extendEnv: false }
}

const safe_chain_proxy = { direct_environment, without_safe_chain_proxy }

export { safe_chain_proxy }
