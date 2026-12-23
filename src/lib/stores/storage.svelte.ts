// Shared localStorage write-failure handling. Stores roll back their in-memory
// state and report here, so the layout can show one clear banner instead of
// losing a character, campaign or note silently when storage is full or blocked.

let storageError = $state<string | null>(null);

export function getStorageError(): string | null {
	return storageError;
}

export function reportStorageError(message: string): void {
	storageError = message;
}

export function clearStorageError(): void {
	storageError = null;
}

/** Human-readable reason for a failed write. */
export function storageSaveMessage(label: string): string {
	return `Could not save ${label}: browser storage is full or blocked. Free up space or download a backup, then try again.`;
}

/** Write one store to localStorage. Reports and returns false on failure. */
export function persistJson(key: string, value: unknown, label: string): boolean {
	try {
		localStorage.setItem(key, JSON.stringify(value));
		clearStorageError();
		return true;
	} catch {
		reportStorageError(storageSaveMessage(label));
		return false;
	}
}
