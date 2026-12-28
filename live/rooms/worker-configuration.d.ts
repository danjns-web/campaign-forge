interface Env {
	ROOM: DurableObjectNamespace;
}

interface ExecutionContext {
	exports: {
		Room: DurableObjectNamespace;
	};
}
