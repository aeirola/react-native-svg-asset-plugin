import type { Stats } from "node:fs";
import * as fs from "node:fs/promises";

export async function lstatIfExists(filePath: string): Promise<Stats | null> {
	try {
		return await fs.lstat(filePath);
	} catch (error: unknown) {
		if (error instanceof Error && "code" in error && error.code === "ENOENT") {
			return null;
		}
		throw error;
	}
}

/**
 * Moves a file or directory, replacing any existing destination.
 * The destination's parent directory must already exist. Source and destination
 * must not refer to the same entry or be ancestors of one another, including
 * through symlinks. These requirements are not checked.
 * If replacement requires removing the destination, a subsequent failure can
 * leave it missing.
 */
export async function move(source: string, destination: string): Promise<void> {
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			await fs.rename(source, destination);
			return;
		} catch (error: unknown) {
			if (!(error instanceof Error && "code" in error)) {
				throw error;
			}

			if (error.code === "EXDEV") {
				// Rename cannot cross filesystems, so copy before removing the source.
				await fs.rm(destination, { recursive: true, force: true });
				await fs.cp(source, destination, {
					recursive: true,
					preserveTimestamps: true,
					verbatimSymlinks: true,
				});
				await fs.rm(source, { recursive: true, force: true });
				return;
			}

			// The destination may already exist or have a conflicting type.
			// These errors can have other causes, so retry only once.
			if (
				attempt === 0 &&
				// An existing entry or non-empty directory blocks replacement.
				(error.code === "EEXIST" ||
					error.code === "ENOTEMPTY" ||
					// A file and directory cannot replace one another via rename.
					error.code === "EISDIR" ||
					error.code === "ENOTDIR")
			) {
				await fs.rm(destination, { recursive: true, force: true });
				continue;
			}
			throw error;
		}
	}
}

export async function getLastModifiedTime(filePath: string): Promise<number> {
	try {
		const fileStats = await fs.stat(filePath);
		return fileStats.mtimeMs;
	} catch {
		return 0;
	}
}

export async function updateLastModifiedTime(filePath: string): Promise<void> {
	const currentTime = Date.now() / 1000;
	try {
		await fs.utimes(filePath, currentTime, currentTime);
	} catch {}
}
