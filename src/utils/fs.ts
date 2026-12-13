import type { Stats } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";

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
 * Moves a file or directory, replacing an existing entry of the same type.
 * The destination's parent directory must already exist.
 */
export async function move(source: string, destination: string): Promise<void> {
	const sourceStats = await fs.lstat(source);
	const destinationStats = await lstatIfExists(destination);
	if (
		destinationStats &&
		((sourceStats.dev === destinationStats.dev &&
			sourceStats.ino === destinationStats.ino) ||
			sourceStats.isDirectory() !== destinationStats.isDirectory())
	) {
		throw new Error("Cannot overwrite the destination entry");
	}

	if (sourceStats.isDirectory()) {
		const relative = path.relative(
			await fs.realpath(source),
			await fs.realpath(path.dirname(destination)),
		);
		if (
			relative !== ".." &&
			!relative.startsWith(`..${path.sep}`) &&
			!path.isAbsolute(relative)
		) {
			throw new Error("Cannot move an entry into itself");
		}
	}

	await fs.rm(destination, { recursive: true, force: true });
	try {
		await fs.rename(source, destination);
	} catch (error: unknown) {
		if (
			!(error instanceof Error && "code" in error && error.code === "EXDEV")
		) {
			throw error;
		}
		await fs.cp(source, destination, {
			recursive: true,
			preserveTimestamps: true,
			verbatimSymlinks: true,
		});
		await fs.rm(source, { recursive: true, force: true });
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
