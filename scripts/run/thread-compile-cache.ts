import { enableCompileCache } from 'node:module'

// A worker thread's compile cache: the one its starter handed it in `workerData.compile_cache`, enabled
// here too — a worker thread does not inherit it (`josh-compile-cache.ts`). It imports nothing else, so
// a worker's entry enables it before loading its own module graph.
function enable(given: unknown): void {
	if (typeof given !== 'object' || given === null || !('compile_cache' in given)) return
	if (typeof given.compile_cache === 'string') enableCompileCache(given.compile_cache)
}

const thread_compile_cache = { enable }

export { thread_compile_cache }
