import { MAX_MAP_BACKGROUND_CHARS, MAX_TOKEN_IMAGE_CHARS } from '#lib/core/vtt.ts';

export const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_IMAGE_FILE_BYTES = 12 * 1024 * 1024;

export function imageFileError(file: File): string | null {
	if (!ALLOWED_IMAGE_TYPES.has(file.type)) return 'Choose a PNG, JPEG or WebP image.';
	if (file.size > MAX_IMAGE_FILE_BYTES) return 'That image is over 12 MB. Choose a smaller file.';
	return null;
}

async function drawResized(
	file: File,
	maxEdge: number
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
	const bitmap = await createImageBitmap(file);
	try {
		const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('This browser could not prepare that image.');
		ctx.drawImage(bitmap, 0, 0, width, height);
		return { canvas, width, height };
	} finally {
		bitmap.close();
	}
}

function encodeCanvas(canvas: HTMLCanvasElement, maxChars: number, startQuality: number): string {
	let mime = 'image/webp';
	let quality = startQuality;
	let url = canvas.toDataURL(mime, quality);
	if (!url.startsWith('data:image/webp')) {
		mime = 'image/jpeg';
		url = canvas.toDataURL(mime, quality);
	}
	while (url.length > maxChars && quality > 0.32) {
		quality = Math.round((quality - 0.08) * 100) / 100;
		url = canvas.toDataURL(mime, quality);
	}
	if (url.length > maxChars) {
		throw new Error('That image is still too large after resizing. Try a smaller or simpler image.');
	}
	return url;
}

export async function prepareMapBackground(file: File): Promise<string> {
	const { canvas } = await drawResized(file, 1200);
	return encodeCanvas(canvas, MAX_MAP_BACKGROUND_CHARS, 0.78);
}

export async function prepareTokenImage(file: File): Promise<string> {
	const { canvas } = await drawResized(file, 128);
	return encodeCanvas(canvas, MAX_TOKEN_IMAGE_CHARS, 0.82);
}

export function readImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
		image.onerror = () => reject(new Error('Could not read that image.'));
		image.src = dataUrl;
	});
}
