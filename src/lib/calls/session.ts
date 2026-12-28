import {
	fetchRoom,
	heartbeat,
	joinRoom,
	leaveRoom,
	publishTracks,
	renegotiate,
	subscribeTracks
} from './api.ts';
import {
	captureAfterClick,
	captureDevice,
	listDevices,
	localDescription,
	stopStream,
	waitForIceGathering
} from './media.ts';
import type { CallParticipant, CallTile, DeviceOption, SessionDescription } from './types.ts';

export interface CallSnapshot {
	joined: boolean;
	joining: boolean;
	roomName: string;
	displayName: string;
	notice: string | null;
	error: string | null;
	muted: boolean;
	cameraOff: boolean;
	audioOnly: boolean;
	tiles: CallTile[];
	devices: DeviceOption[];
	audioDeviceId: string;
	videoDeviceId: string;
}

type Listener = (snapshot: CallSnapshot) => void;

export class CallSession {
	private listeners = new Set<Listener>();
	private memberId = '';
	private memberToken = '';
	private iceServers: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
	private localStream: MediaStream | null = null;
	private publisher: RTCPeerConnection | null = null;
	private subscriber: RTCPeerConnection | null = null;
	private remoteStreams = new Map<string, MediaStream>();
	private midToMember = new Map<string, string>();
	private participants: CallParticipant[] = [];
	private pollTimer: ReturnType<typeof setInterval> | null = null;
	private subscribeQueue: Promise<void> = Promise.resolve();
	private state: CallSnapshot = emptySnapshot();

	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		listener(this.snapshot());
		return () => this.listeners.delete(listener);
	}

	snapshot(): CallSnapshot {
		return {
			...this.state,
			tiles: this.state.tiles.map((tile) => ({ ...tile })),
			devices: this.state.devices.map((device) => ({ ...device }))
		};
	}

	async join(roomName: string, displayName: string): Promise<void> {
		if (this.state.joined || this.state.joining) return;
		this.patch({ joining: true, error: null, notice: null, roomName, displayName });
		try {
			// Ask the service first, so an unconfigured call never prompts for a camera.
			const joined = await joinRoom(roomName, displayName);
			this.memberId = joined.memberId;
			this.memberToken = joined.memberToken;
			this.iceServers = joined.iceServers;
			this.participants = joined.participants;
			const capture = await captureAfterClick({
				audioDeviceId: this.state.audioDeviceId || undefined,
				videoDeviceId: this.state.videoDeviceId || undefined
			});
			this.localStream = capture.stream;
			this.patch({
				audioOnly: capture.audioOnly,
				notice: capture.notice,
				cameraOff: capture.audioOnly,
				devices: await listDevices()
			});
			await this.publishLocal();
			await this.syncSubscriptions();
			this.startPolling();
			this.patch({ joined: true, joining: false });
			this.refreshTiles();
		} catch (error) {
			const memberId = this.memberId;
			const memberToken = this.memberToken;
			await this.cleanupLocal();
			if (memberId && memberToken) {
				try {
					await leaveRoom(memberId, memberToken);
				} catch {
					// The stale-member cleanup will remove this membership later.
				}
			}
			this.patch({
				joining: false,
				joined: false,
				error: error instanceof Error ? error.message : 'Could not join the call.'
			});
		}
	}

	async leave(): Promise<void> {
		const memberId = this.memberId;
		const memberToken = this.memberToken;
		this.stopPolling();
		try {
			if (memberId && memberToken) await leaveRoom(memberId, memberToken);
		} catch {
			// Local tracks still stop if the Worker leave call fails.
		}
		await this.cleanupLocal();
		this.patch({
			...emptySnapshot(),
			devices: this.state.devices,
			audioDeviceId: this.state.audioDeviceId,
			videoDeviceId: this.state.videoDeviceId
		});
	}

	setMuted(muted: boolean): void {
		if (!this.localStream) return;
		for (const track of this.localStream.getAudioTracks()) track.enabled = !muted;
		this.patch({ muted });
		this.refreshTiles();
	}

	setCameraOff(cameraOff: boolean): void {
		if (!this.localStream) return;
		for (const track of this.localStream.getVideoTracks()) track.enabled = !cameraOff;
		this.patch({ cameraOff });
		this.refreshTiles();
	}

	async switchDevice(kind: 'audioinput' | 'videoinput', deviceId: string): Promise<void> {
		if (!this.state.joined) {
			this.patch(kind === 'audioinput' ? { audioDeviceId: deviceId } : { videoDeviceId: deviceId });
			return;
		}
		try {
			const constraints: MediaStreamConstraints =
				kind === 'audioinput'
					? { audio: { deviceId: { exact: deviceId } }, video: false }
					: { audio: false, video: { deviceId: { exact: deviceId } } };
			const next = await captureDevice(constraints);
			const newTrack = kind === 'audioinput' ? next.getAudioTracks()[0] : next.getVideoTracks()[0];
			if (!newTrack || !this.localStream || !this.publisher) {
				stopStream(next);
				return;
			}
			const sender = this.publisher.getSenders().find((item) => item.track?.kind === newTrack.kind);
			if (sender) await sender.replaceTrack(newTrack);
			const oldTracks =
				kind === 'audioinput' ? this.localStream.getAudioTracks() : this.localStream.getVideoTracks();
			for (const track of oldTracks) {
				this.localStream.removeTrack(track);
				track.stop();
			}
			this.localStream.addTrack(newTrack);
			if (kind === 'audioinput') newTrack.enabled = !this.state.muted;
			if (kind === 'videoinput') newTrack.enabled = !this.state.cameraOff;
			this.patch(kind === 'audioinput' ? { audioDeviceId: deviceId } : { videoDeviceId: deviceId });
			this.refreshTiles();
		} catch {
			this.patch({ error: 'Could not switch that device.' });
		}
	}

	private async publishLocal(): Promise<void> {
		if (!this.localStream) throw new Error('No local media to publish.');
		this.publisher = new RTCPeerConnection({ iceServers: this.iceServers });
		const tracks = [];
		for (const track of this.localStream.getTracks()) {
			const transceiver = this.publisher.addTransceiver(track, { direction: 'sendonly' });
			tracks.push({ track, transceiver });
		}
		const offer = await this.publisher.createOffer();
		await this.publisher.setLocalDescription(offer);
		await waitForIceGathering(this.publisher);
		const published = tracks
			.map(({ track, transceiver }) => ({
				mid: transceiver.mid ?? '',
				trackName: track.kind === 'video' ? 'camera' : 'microphone',
				kind: track.kind === 'video' ? ('video' as const) : ('audio' as const)
			}))
			.filter((track) => track.mid);
		if (published.length === 0) throw new Error('The browser did not assign media identifiers.');
		const result = await publishTracks(
			this.memberId,
			this.memberToken,
			localDescription(this.publisher),
			published
		);
		if (!result.sessionDescription) throw new Error('The media server did not return a session description.');
		if (result.requiresImmediateRenegotiation && result.sessionDescription.type === 'offer') {
			await this.publisher.setRemoteDescription(result.sessionDescription);
			const answer = await this.publisher.createAnswer();
			await this.publisher.setLocalDescription(answer);
			await waitForIceGathering(this.publisher);
			await renegotiate(
				this.memberId,
				this.memberToken,
				'publish',
				localDescription(this.publisher) as SessionDescription
			);
			return;
		}
		await this.publisher.setRemoteDescription(result.sessionDescription);
	}

	private async syncSubscriptions(): Promise<void> {
		this.subscribeQueue = this.subscribeQueue.then(() => this.runSubscribe());
		await this.subscribeQueue;
	}

	private async runSubscribe(): Promise<void> {
		if (!this.memberId) return;
		const result = await subscribeTracks(this.memberId, this.memberToken);
		this.participants = result.participants;
		if (!result.sessionDescription || result.tracks.length === 0) {
			this.refreshTiles();
			return;
		}
		if (!this.subscriber) {
			this.subscriber = new RTCPeerConnection({ iceServers: this.iceServers });
			this.subscriber.addEventListener('track', (event) => this.onRemoteTrack(event));
		}
		for (const track of result.tracks) {
			if (track.memberId) this.midToMember.set(track.mid, track.memberId);
		}
		await this.subscriber.setRemoteDescription(result.sessionDescription);
		const answer = await this.subscriber.createAnswer();
		await this.subscriber.setLocalDescription(answer);
		await waitForIceGathering(this.subscriber);
		await renegotiate(
			this.memberId,
			this.memberToken,
			'subscribe',
			localDescription(this.subscriber) as SessionDescription
		);
		this.refreshTiles();
	}

	private onRemoteTrack(event: RTCTrackEvent): void {
		const mid = event.transceiver.mid;
		if (!mid) return;
		const memberId = this.midToMember.get(mid);
		if (!memberId) return;
		let stream = this.remoteStreams.get(memberId);
		if (!stream) {
			stream = new MediaStream();
			this.remoteStreams.set(memberId, stream);
		}
		stream.addTrack(event.track);
		this.refreshTiles();
	}

	private startPolling(): void {
		this.stopPolling();
		this.pollTimer = setInterval(() => {
			void this.poll();
		}, 2500);
	}

	private stopPolling(): void {
		if (this.pollTimer) clearInterval(this.pollTimer);
		this.pollTimer = null;
	}

	private async poll(): Promise<void> {
		if (!this.memberId) return;
		try {
			await heartbeat(this.memberId, this.memberToken);
			const room = await fetchRoom(this.memberId, this.memberToken);
			this.participants = room.participants;
			await this.syncSubscriptions();
			this.refreshTiles();
		} catch (error) {
			this.patch({
				error: error instanceof Error ? error.message : 'The call lost contact with the room.'
			});
		}
	}

	private refreshTiles(): void {
		const tiles: CallTile[] = [];
		const self = this.participants.find((participant) => participant.self);
		tiles.push({
			id: this.memberId || 'self',
			displayName: this.state.displayName || self?.displayName || 'You',
			self: true,
			stream: this.localStream,
			cameraOff: this.state.cameraOff || this.state.audioOnly,
			muted: this.state.muted
		});
		for (const participant of this.participants) {
			if (participant.self) continue;
			tiles.push({
				id: participant.id,
				displayName: participant.displayName,
				self: false,
				stream: this.remoteStreams.get(participant.id) ?? null,
				cameraOff: !participant.publications.some((publication) => publication.kind === 'video'),
				muted: false
			});
		}
		this.patch({ tiles });
	}

	private async cleanupLocal(): Promise<void> {
		this.stopPolling();
		stopStream(this.localStream);
		this.localStream = null;
		this.publisher?.close();
		this.subscriber?.close();
		this.publisher = null;
		this.subscriber = null;
		this.remoteStreams.clear();
		this.midToMember.clear();
		this.memberId = '';
		this.memberToken = '';
		this.participants = [];
	}

	private patch(partial: Partial<CallSnapshot>): void {
		this.state = { ...this.state, ...partial };
		const snap = this.snapshot();
		for (const listener of this.listeners) listener(snap);
	}
}

function emptySnapshot(): CallSnapshot {
	return {
		joined: false,
		joining: false,
		roomName: '',
		displayName: '',
		notice: null,
		error: null,
		muted: false,
		cameraOff: false,
		audioOnly: false,
		tiles: [],
		devices: [],
		audioDeviceId: '',
		videoDeviceId: ''
	};
}
