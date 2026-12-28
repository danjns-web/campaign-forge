export interface IceServer {
	urls: string;
}

export interface CallPublication {
	sessionId: string;
	trackName: string;
	kind: 'audio' | 'video';
}

export interface CallParticipant {
	id: string;
	displayName: string;
	self: boolean;
	publications: CallPublication[];
}

export interface CallTile {
	id: string;
	displayName: string;
	self: boolean;
	stream: MediaStream | null;
	cameraOff: boolean;
	muted: boolean;
}

export interface DeviceOption {
	deviceId: string;
	label: string;
	kind: 'audioinput' | 'videoinput';
}

export interface JoinResult {
	memberId: string;
	memberToken: string;
	roomName: string;
	displayName: string;
	iceServers: IceServer[];
	participants: CallParticipant[];
}

export interface SessionDescription {
	type: 'offer' | 'answer';
	sdp: string;
}
