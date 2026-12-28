import type { DeviceOption } from './types.ts';

export interface CaptureResult {
	stream: MediaStream;
	audioOnly: boolean;
	notice: string | null;
}

export async function captureAfterClick(options?: {
	audioDeviceId?: string;
	videoDeviceId?: string;
}): Promise<CaptureResult> {
	const audio: MediaTrackConstraints | boolean = options?.audioDeviceId
		? { deviceId: { exact: options.audioDeviceId } }
		: true;
	const video: MediaTrackConstraints | boolean = options?.videoDeviceId
		? { deviceId: { exact: options.videoDeviceId } }
		: true;

	try {
		const stream = await getUserMediaWithTimeout({ audio, video });
		return { stream, audioOnly: false, notice: null };
	} catch {
		try {
			const stream = await getUserMediaWithTimeout({ audio, video: false });
			return {
				stream,
				audioOnly: true,
				notice: 'Camera permission was refused, so this call is audio only.'
			};
		} catch {
			throw new Error('Microphone access is needed to join a call.');
		}
	}
}

export async function captureDevice(constraints: MediaStreamConstraints): Promise<MediaStream> {
	return getUserMediaWithTimeout(constraints);
}

async function getUserMediaWithTimeout(
	constraints: MediaStreamConstraints,
	timeoutMs = 12000
): Promise<MediaStream> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const pending = navigator.mediaDevices.getUserMedia(constraints);
	try {
		return await Promise.race([
			pending,
			new Promise<MediaStream>((_, reject) => {
				timer = setTimeout(() => reject(new Error('Media permission timed out.')), timeoutMs);
			})
		]);
	} catch (error) {
		void pending.then(stopStream).catch(() => undefined);
		throw error;
	} finally {
		if (timer) clearTimeout(timer);
	}
}

export async function listDevices(): Promise<DeviceOption[]> {
	if (!navigator.mediaDevices?.enumerateDevices) return [];
	const devices = await navigator.mediaDevices.enumerateDevices();
	return devices
		.filter((device) => device.kind === 'audioinput' || device.kind === 'videoinput')
		.map((device, index) => ({
			deviceId: device.deviceId,
			kind: device.kind as 'audioinput' | 'videoinput',
			label:
				device.label ||
				(device.kind === 'audioinput' ? `Microphone ${index + 1}` : `Camera ${index + 1}`)
		}));
}

export function stopStream(stream: MediaStream | null): void {
	if (!stream) return;
	for (const track of stream.getTracks()) track.stop();
}

export async function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
	if (pc.iceGatheringState === 'complete') return;
	await new Promise<void>((resolve) => {
		const finish = () => {
			pc.removeEventListener('icegatheringstatechange', onChange);
			resolve();
		};
		const onChange = () => {
			if (pc.iceGatheringState === 'complete') finish();
		};
		pc.addEventListener('icegatheringstatechange', onChange);
		setTimeout(finish, timeoutMs);
	});
}

export function localDescription(pc: RTCPeerConnection): { type: 'offer' | 'answer'; sdp: string } {
	const description = pc.localDescription;
	if (!description?.sdp || (description.type !== 'offer' && description.type !== 'answer')) {
		throw new Error('The browser did not produce a local session description.');
	}
	return { type: description.type, sdp: description.sdp };
}
