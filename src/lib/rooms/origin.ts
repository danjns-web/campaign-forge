/** Origins allowed to talk to the live rooms Worker. */

export const APP_ORIGIN = 'https://campaign-forge.danjns.workers.dev';

export function isAllowedRoomOrigin(origin: string | null | undefined): boolean {
	if (!origin) return false;
	if (origin === APP_ORIGIN) return true;
	try {
		const url = new URL(origin);
		const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
		return local && (url.protocol === 'http:' || url.protocol === 'https:');
	} catch {
		return false;
	}
}

export function roomsWorkerOrigin(pageHostname: string, pageProtocol = 'http:'): string {
	if (pageHostname === 'localhost' || pageHostname === '127.0.0.1') {
		return `${pageProtocol}//127.0.0.1:8788`;
	}
	return 'https://campaign-forge-rooms.danjns.workers.dev';
}
