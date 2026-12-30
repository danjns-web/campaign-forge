import {
	CallApiError,
	continueCall,
	fetchRoom,
	heartbeat,
	joinRoom,
	leaveRoom,
	publishTracks,
	renegotiate,
	subscribeTracks
} from './api.ts';
import {
	HIDDEN_LEAVE_MS,
	HIDDEN_LEFT_MESSAGE,
	IDLE_COUNTDOWN_MS,
	IDLE_PROMPT_MS,
	MAX_CALL_COUNTDOWN_MS,
	MAX_CALL_MS,
	MAX_POLL_FAILURES,
	POLL_INTERVAL_MS
} from './limits.ts';
import {
	captureAfterClick,
	captureDevice,
	listDevices,
	localDescription,
	stopStream,
	waitForIceGathering
} from './media.ts';
import type { CallParticipant, CallTile, DeviceOption, SessionDescription } from './types.ts';

export type CallPromptKind = 'idle' | 'max-call';

export interface CallPrompt {
	kind: CallPromptKind;
	message: string;
	countdownSeconds: number;
	primaryLabel: string;
}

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
	prompt: CallPrompt | null;
	rejoinAvailable: boolean;
}

type Listener = (snapshot: CallSnapshot) => void;

interface LeaveContext {
	memberId: string;
	memberToken: string;
	roomName: string;
	displayName: string;
	devices: DeviceOption[];
	audioDeviceId: string;
	videoDeviceId: string;
}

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
	private pollInFlight = false;
	private pollFailures = 0;
	private subscribeQueue: Promise<void> = Promise.resolve();
	private state: CallSnapshot = emptySnapshot();

	private hiddenAt: number | null = null;
	private hiddenLeaveTimer: ReturnType<typeof setTimeout> | null = null;
	private idleTimer: ReturnType<typeof setTimeout> | null = null;
	private idleCountdownTimer: ReturnType<typeof setInterval> | null = null;
	private idleLeaveTimer: ReturnType<typeof setTimeout> | null = null;
	private idleDeadline = 0;
	private maxCallTimer: ReturnType<typeof setTimeout> | null = null;
	private maxCountdownTimer: ReturnType<typeof setInterval> | null = null;
	private maxLeaveTimer: ReturnType<typeof setTimeout> | null = null;
	private maxCountdownDeadline = 0;
	private lastInteractionAt = 0;
	private windowStartedAt = 0;
	private confirming = false;

	private visibilityListener = (): void => {
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
			this.handleHidden();
		} else {
			this.handleVisible();
		}
	};
	private pageHideListener = (): void => this.handleHidden();
	private pageShowListener = (): void => this.handleVisible();
	private interactionListener = (): void => this.handleInteraction();

	constructor() {
		if (typeof document !== 'undefined') {
			document.addEventListener?.('visibilitychange', this.visibilityListener);
		}
		if (typeof window !== 'undefined') {
			window.addEventListener?.('pagehide', this.pageHideListener);
			window.addEventListener?.('pageshow', this.pageShowListener);
			// Interaction-only idle detection keeps this usable without asking for
			// microphone permission a second time for an AnalyserNode.
			window.addEventListener?.('touchstart', this.interactionListener);
			window.addEventListener?.('click', this.interactionListener);
			window.addEventListener?.('keydown', this.interactionListener);
		}
	}

	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		listener(this.snapshot());
		return () => this.listeners.delete(listener);
	}

	snapshot(): CallSnapshot {
		return {
			...this.state,
			tiles: this.state.tiles.map((tile) => ({ ...tile })),
			devices: this.state.devices.map((device) => ({ ...device })),
			prompt: this.state.prompt ? { ...this.state.prompt } : null
		};
	}

	async join(roomName: string, displayName: string): Promise<void> {
		if (this.state.joined || this.state.joining) return;
		this.stopPromptTimers();
		this.pollFailures = 0;
		this.confirming = false;
		this.patch({
			joining: true,
			error: null,
			notice: null,
			roomName,
			displayName,
			prompt: null,
			rejoinAvailable: false
		});
		try {
			// Ask the service first, so an unconfigured call never prompts for a camera.
			const joined = await joinRoom(roomName, displayName);
			this.memberId = joined.memberId;
			this.memberToken = joined.memberToken;
			this.iceServers = joined.iceServers;
			this.participants = joined.participants;
			this.windowStartedAt = Date.now();
			this.lastInteractionAt = this.windowStartedAt;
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
			this.patch({ joined: true, joining: false });
			if (this.hiddenAt === null) {
				this.startPolling();
				this.armIdle();
				this.armMaxCall();
			}
			this.refreshTiles();
		} catch (error) {
			const memberId = this.memberId;
			const memberToken = this.memberToken;
			this.cleanupLocal();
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

	async rejoin(): Promise<void> {
		if (this.state.joined || this.state.joining) return;
		await this.join(this.state.roomName, this.state.displayName);
	}

	async leave(): Promise<void> {
		const context = this.beginLeave();
		this.patch(this.leftSnapshot(context));
		await this.sendLeave(context);
	}

	async destroy(): Promise<void> {
		if (typeof document !== 'undefined') {
			document.removeEventListener?.('visibilitychange', this.visibilityListener);
		}
		if (typeof window !== 'undefined') {
			window.removeEventListener?.('pagehide', this.pageHideListener);
			window.removeEventListener?.('pageshow', this.pageShowListener);
			window.removeEventListener?.('touchstart', this.interactionListener);
			window.removeEventListener?.('click', this.interactionListener);
			window.removeEventListener?.('keydown', this.interactionListener);
		}
		await this.leave();
	}

	async confirmPresent(): Promise<void> {
		if (this.state.prompt?.kind !== 'idle') return;
		this.lastInteractionAt = Date.now();
		this.clearIdleTimers();
		this.patch({ prompt: null, error: null });
		this.armIdle();
	}

	async keepGoing(): Promise<void> {
		if (this.state.prompt?.kind !== 'max-call' || this.confirming || !this.memberId) return;
		this.confirming = true;
		const memberId = this.memberId;
		const memberToken = this.memberToken;
		try {
			const result = await continueCall(memberId, memberToken);
			if (!this.state.joined || this.memberId !== memberId) return;
			this.windowStartedAt =
				typeof result.callWindowStart === 'number' ? result.callWindowStart : Date.now();
			this.lastInteractionAt = Date.now();
			this.clearMaxCallTimers();
			this.clearIdleTimers();
			this.patch({ prompt: null, error: null, notice: null });
			this.armIdle();
			this.armMaxCall();
		} catch (error) {
			if (isAuthError(error)) {
				this.leaveLocally(errorMessage(error, 'The call could not be continued.'));
				return;
			}
			this.patch({ error: errorMessage(error, 'Could not extend the call.') });
		} finally {
			this.confirming = false;
		}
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
		if (this.hiddenAt !== null || !this.memberId) return;
		this.pollTimer = setInterval(() => {
			void this.poll();
		}, POLL_INTERVAL_MS);
	}

	private stopPolling(): void {
		if (this.pollTimer !== null) clearInterval(this.pollTimer);
		this.pollTimer = null;
	}

	private async poll(): Promise<void> {
		if (!this.memberId || this.hiddenAt !== null || this.pollInFlight) return;
		this.pollInFlight = true;
		try {
			const beat = await heartbeat(this.memberId, this.memberToken);
			if (this.hiddenAt !== null || !this.state.joined) return;
			this.participants = beat.participants;
			const room = await fetchRoom(this.memberId, this.memberToken);
			if (this.hiddenAt !== null || !this.state.joined) return;
			this.participants = room.participants;
			this.pollFailures = 0;
			this.patch({ error: null });
			await this.syncSubscriptions();
			if (this.hiddenAt !== null || !this.state.joined) return;
			this.refreshTiles();
		} catch (error) {
			if (isAuthError(error)) {
				this.leaveLocally(errorMessage(error, 'The call is no longer available.'));
				return;
			}
			this.pollFailures += 1;
			this.patch({ error: errorMessage(error, 'The call lost contact with the room.') });
			if (this.pollFailures >= MAX_POLL_FAILURES) this.stopPolling();
		} finally {
			this.pollInFlight = false;
		}
	}

	private handleHidden(): void {
		if (this.hiddenAt !== null) return;
		this.hiddenAt = Date.now();
		this.stopPolling();
		this.stopPromptTimers();
		if (this.state.prompt) this.patch({ prompt: null });
		this.hiddenLeaveTimer = setTimeout(() => {
			if (
				this.hiddenAt !== null &&
				Date.now() - this.hiddenAt >= HIDDEN_LEAVE_MS &&
				(this.state.joined || this.state.joining)
			) {
				void this.leaveHidden();
			}
		}, HIDDEN_LEAVE_MS);
	}

	private handleVisible(): void {
		if (this.hiddenAt === null) return;
		const hiddenFor = Date.now() - this.hiddenAt;
		this.clearHiddenTimer();
		if (hiddenFor >= HIDDEN_LEAVE_MS) {
			void this.leaveHidden();
			return;
		}
		this.hiddenAt = null;
		if (this.state.rejoinAvailable) return;
		if (this.state.joined) {
			this.startPolling();
			this.armIdle();
			this.armMaxCall();
		}
	}

	private handleInteraction(): void {
		if (!this.state.joined || this.hiddenAt !== null) return;
		this.lastInteractionAt = Date.now();
		if (this.state.prompt?.kind === 'max-call') return;
		if (this.state.prompt?.kind === 'idle') {
			this.clearIdleTimers();
			this.patch({ prompt: null });
		}
		this.armIdle();
	}

	private armIdle(): void {
		this.clearIdleTimers();
		if (!this.state.joined || this.hiddenAt !== null || this.state.prompt?.kind === 'max-call') return;
		const elapsed = Math.max(0, Date.now() - this.lastInteractionAt);
		if (elapsed >= IDLE_PROMPT_MS) {
			this.showIdlePrompt();
			return;
		}
		this.idleTimer = setTimeout(() => this.showIdlePrompt(), IDLE_PROMPT_MS - elapsed);
	}

	private showIdlePrompt(): void {
		if (!this.state.joined || this.hiddenAt !== null || this.state.prompt?.kind === 'max-call') return;
		this.clearIdleTimers();
		this.idleDeadline = Date.now() + IDLE_COUNTDOWN_MS;
		this.patch({
			prompt: {
				kind: 'idle',
				message: 'Are you still there?',
				countdownSeconds: IDLE_COUNTDOWN_MS / 1000,
				primaryLabel: "I'm here"
			}
		});
		this.idleCountdownTimer = setInterval(() => this.tickIdle(), 1000);
		this.idleLeaveTimer = setTimeout(() => {
			void this.leaveWithNotice('You left the call because there was no response.');
		}, IDLE_COUNTDOWN_MS);
	}

	private tickIdle(): void {
		if (this.state.prompt?.kind !== 'idle') return;
		const countdownSeconds = Math.max(0, Math.ceil((this.idleDeadline - Date.now()) / 1000));
		this.patch({ prompt: { ...this.state.prompt, countdownSeconds } });
	}

	private armMaxCall(): void {
		this.clearMaxCallTimers();
		if (!this.state.joined || this.hiddenAt !== null || this.state.prompt?.kind === 'max-call') return;
		const elapsed = Math.max(0, Date.now() - this.windowStartedAt);
		if (elapsed >= MAX_CALL_MS) {
			this.showMaxCallPrompt();
			return;
		}
		this.maxCallTimer = setTimeout(() => this.showMaxCallPrompt(), MAX_CALL_MS - elapsed);
	}

	private showMaxCallPrompt(): void {
		if (!this.state.joined || this.hiddenAt !== null) return;
		this.clearMaxCallTimers();
		this.clearIdleTimers();
		this.maxCountdownDeadline = Date.now() + MAX_CALL_COUNTDOWN_MS;
		this.patch({
			prompt: {
				kind: 'max-call',
				message: 'This call has been running for 4 hours. Keep going?',
				countdownSeconds: MAX_CALL_COUNTDOWN_MS / 1000,
				primaryLabel: 'Keep going'
			}
		});
		this.maxCountdownTimer = setInterval(() => this.tickMaxCall(), 1000);
		this.maxLeaveTimer = setTimeout(() => {
			void this.leaveWithNotice('You left the call because it was not continued.');
		}, MAX_CALL_COUNTDOWN_MS);
	}

	private tickMaxCall(): void {
		if (this.state.prompt?.kind !== 'max-call') return;
		const countdownSeconds = Math.max(0, Math.ceil((this.maxCountdownDeadline - Date.now()) / 1000));
		this.patch({ prompt: { ...this.state.prompt, countdownSeconds } });
	}

	private clearIdleTimers(): void {
		if (this.idleTimer !== null) clearTimeout(this.idleTimer);
		if (this.idleCountdownTimer !== null) clearInterval(this.idleCountdownTimer);
		if (this.idleLeaveTimer !== null) clearTimeout(this.idleLeaveTimer);
		this.idleTimer = null;
		this.idleCountdownTimer = null;
		this.idleLeaveTimer = null;
		this.idleDeadline = 0;
	}

	private clearMaxCallTimers(): void {
		if (this.maxCallTimer !== null) clearTimeout(this.maxCallTimer);
		if (this.maxCountdownTimer !== null) clearInterval(this.maxCountdownTimer);
		if (this.maxLeaveTimer !== null) clearTimeout(this.maxLeaveTimer);
		this.maxCallTimer = null;
		this.maxCountdownTimer = null;
		this.maxLeaveTimer = null;
		this.maxCountdownDeadline = 0;
	}

	private stopPromptTimers(): void {
		this.clearIdleTimers();
		this.clearMaxCallTimers();
	}

	private clearHiddenTimer(): void {
		if (this.hiddenLeaveTimer !== null) clearTimeout(this.hiddenLeaveTimer);
		this.hiddenLeaveTimer = null;
	}

	private beginLeave(): LeaveContext {
		this.stopPolling();
		this.stopPromptTimers();
		this.clearHiddenTimer();
		this.hiddenAt = null;
		const context: LeaveContext = {
			memberId: this.memberId,
			memberToken: this.memberToken,
			roomName: this.state.roomName,
			displayName: this.state.displayName,
			devices: this.state.devices,
			audioDeviceId: this.state.audioDeviceId,
			videoDeviceId: this.state.videoDeviceId
		};
		this.cleanupLocal();
		return context;
	}

	private leftSnapshot(context: LeaveContext): CallSnapshot {
		return {
			...emptySnapshot(),
			roomName: context.roomName,
			displayName: context.displayName,
			devices: context.devices,
			audioDeviceId: context.audioDeviceId,
			videoDeviceId: context.videoDeviceId
		};
	}

	private async sendLeave(context: LeaveContext): Promise<void> {
		if (!context.memberId || !context.memberToken) return;
		try {
			await leaveRoom(context.memberId, context.memberToken);
		} catch {
			// Local tracks still stop if the Worker leave call fails.
		}
	}

	private async leaveHidden(): Promise<void> {
		if (!this.state.joined && !this.state.joining && this.state.rejoinAvailable) {
			this.patch({ notice: HIDDEN_LEFT_MESSAGE });
			return;
		}
		const context = this.beginLeave();
		this.patch({
			...this.leftSnapshot(context),
			notice: HIDDEN_LEFT_MESSAGE,
			rejoinAvailable: true
		});
		await this.sendLeave(context);
	}

	private async leaveWithNotice(message: string): Promise<void> {
		if (!this.state.joined && !this.state.joining) return;
		const context = this.beginLeave();
		this.patch({ ...this.leftSnapshot(context), notice: message });
		await this.sendLeave(context);
	}

	private leaveLocally(message: string): void {
		const context = this.beginLeave();
		this.patch({ ...this.leftSnapshot(context), error: message });
	}

	private async cleanupLocal(): Promise<void> {
		this.stopPolling();
		this.stopPromptTimers();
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

	private patch(partial: Partial<CallSnapshot>): void {
		this.state = { ...this.state, ...partial };
		const snap = this.snapshot();
		for (const listener of this.listeners) listener(snap);
	}
}

function isAuthError(error: unknown): boolean {
	const status = errorStatus(error);
	return status === 401 || status === 410;
}

function errorStatus(error: unknown): number | null {
	if (error instanceof CallApiError) return error.status;
	if (error && typeof error === 'object' && 'status' in error) {
		const status = (error as { status?: unknown }).status;
		if (typeof status === 'number') return status;
	}
	return null;
}

function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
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
		videoDeviceId: '',
		prompt: null,
		rejoinAvailable: false
	};
}
