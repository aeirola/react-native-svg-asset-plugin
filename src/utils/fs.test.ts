import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, it as baseIt, describe, expect, vi } from "vitest";
import * as fsUtils from "./fs";

vi.mock("node:fs/promises", async (importOriginal) => {
	const original = await importOriginal<typeof import("node:fs/promises")>();
	return { ...original, rename: vi.fn(original.rename) };
});

describe("fsUtils", () => {
	const it = baseIt.extend<{
		testfilePath: string;
		nonexistingFilePath: string;
	}>({
		testfilePath: async ({}, use) => {
			const tmpDir = await fs.mkdtemp(
				path.join(os.tmpdir(), "react-native-svg-asset-plugin-"),
			);
			const testfilePath = path.join(tmpDir, "testfile");
			await fs.writeFile(testfilePath, "Empty file for testing fs functions");

			await use(testfilePath);

			await fs.rm(tmpDir, { recursive: true, force: true });
		},

		nonexistingFilePath: async ({}, use) => {
			const tmpDir = await fs.mkdtemp(
				path.join(os.tmpdir(), "react-native-svg-asset-plugin-"),
			);
			const filePath = path.join(tmpDir, "non-existent-file");

			await use(filePath);

			await fs.rm(tmpDir, { recursive: true, force: true });
		},
	});
	describe("getLastModifiedTime", () => {
		it("returns millisecond time for existing files", async ({
			testfilePath,
		}) => {
			expect(await fsUtils.getLastModifiedTime(testfilePath)).toBeGreaterThan(
				1590000000000,
			);
		});

		it("returns 0 on nonexisting files", async ({ nonexistingFilePath }) => {
			expect(await fsUtils.getLastModifiedTime(nonexistingFilePath)).toBe(0);
		});
	});

	describe("updateLastModifiedTime", () => {
		it("updates modified time of existing files", async ({ testfilePath }) => {
			const currentTime = Date.now();
			await fsUtils.updateLastModifiedTime(testfilePath);

			const modifiedTime = await fsUtils.getLastModifiedTime(testfilePath);
			expect(modifiedTime).toBeGreaterThan(currentTime - 5000);
			expect(modifiedTime).toBeLessThan(currentTime + 5000);
		});

		it("does not fail on unexisting files", async ({ nonexistingFilePath }) => {
			await fsUtils.updateLastModifiedTime(nonexistingFilePath);
		});
	});

	describe("move", () => {
		afterEach(() => {
			vi.clearAllMocks();
		});

		it("reports a missing source", async ({ nonexistingFilePath }) => {
			const destination = `${nonexistingFilePath}-dest`;
			await fs.writeFile(destination, "existing");
			await expect(
				fsUtils.move(nonexistingFilePath, destination),
			).rejects.toMatchObject({ code: "ENOENT" });
			expect(await fs.readFile(destination, "utf8")).toBe("existing");
		});

		it("retries after a destination collision", async ({ testfilePath }) => {
			const destination = `${testfilePath}-dest`;
			await fs.writeFile(destination, "existing");
			const rename = vi
				.mocked(fs.rename)
				.mockRejectedValueOnce(
					Object.assign(new Error("destination exists"), { code: "EEXIST" }),
				);

			await fsUtils.move(testfilePath, destination);

			expect(rename).toHaveBeenCalledTimes(2);
			expect(await fs.readFile(destination, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
		});

		it("retries directory errors without checking entry types", async ({
			testfilePath,
		}) => {
			const destination = `${testfilePath}-dest`;
			await fs.writeFile(destination, "existing");
			vi.mocked(fs.rename).mockRejectedValueOnce(
				Object.assign(new Error("not a directory"), { code: "ENOTDIR" }),
			);

			await fsUtils.move(testfilePath, destination);

			expect(await fs.readFile(destination, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
		});

		it("copies across filesystems if the retry reports EXDEV", async ({
			testfilePath,
		}) => {
			const destination = `${testfilePath}-dest`;
			await fs.writeFile(destination, "existing");
			vi.mocked(fs.rename)
				.mockRejectedValueOnce(
					Object.assign(new Error("destination exists"), { code: "EEXIST" }),
				)
				.mockRejectedValueOnce(
					Object.assign(new Error("cross-device"), { code: "EXDEV" }),
				);

			await fsUtils.move(testfilePath, destination);

			expect(await fs.readFile(destination, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
			expect(await fsUtils.lstatIfExists(testfilePath)).toBeNull();
		});

		it("copies directories across filesystems and preserves timestamps", async ({
			testfilePath,
		}) => {
			const tmpDir = path.dirname(testfilePath);
			const sourceDir = path.join(tmpDir, "source");
			const destinationDir = path.join(tmpDir, "destination");
			const sourceFile = path.join(sourceDir, "file.png");
			const destinationFile = path.join(destinationDir, "file.png");
			const timestamp = new Date("2020-01-01T00:00:00Z");
			await fs.mkdir(sourceDir);
			await fs.writeFile(sourceFile, "cached");
			await fs.utimes(sourceFile, timestamp, timestamp);
			await fs.mkdir(destinationDir);
			await fs.writeFile(path.join(destinationDir, "stale.png"), "stale");
			const rename = vi
				.mocked(fs.rename)
				.mockRejectedValueOnce(
					Object.assign(new Error("cross-device"), { code: "EXDEV" }),
				);

			await fsUtils.move(sourceDir, destinationDir);

			expect(rename).toHaveBeenCalledOnce();
			expect(await fs.readFile(destinationFile, "utf8")).toBe("cached");
			expect(await fsUtils.lstatIfExists(sourceDir)).toBeNull();
			expect(
				await fsUtils.lstatIfExists(path.join(destinationDir, "stale.png")),
			).toBeNull();
			expect((await fs.stat(destinationFile)).mtimeMs).toBe(
				timestamp.getTime(),
			);
		});

		it("replaces a directory with a file", async ({ testfilePath }) => {
			const destinationDir = path.join(
				path.dirname(testfilePath),
				"destination",
			);
			await fs.mkdir(destinationDir);
			await fs.writeFile(path.join(destinationDir, "keep"), "existing");
			vi.mocked(fs.rename).mockRejectedValueOnce(
				Object.assign(new Error("destination is a directory"), {
					code: "EISDIR",
				}),
			);

			await fsUtils.move(testfilePath, destinationDir);
			expect(await fs.readFile(destinationDir, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
		});

		it("preserves the destination on unrelated rename errors", async ({
			testfilePath,
		}) => {
			const destination = `${testfilePath}-dest`;
			await fs.writeFile(destination, "existing");
			vi.mocked(fs.rename).mockRejectedValueOnce(
				Object.assign(new Error("permission denied"), { code: "EACCES" }),
			);

			await expect(
				fsUtils.move(testfilePath, destination),
			).rejects.toMatchObject({
				code: "EACCES",
			});
			expect(await fs.readFile(destination, "utf8")).toBe("existing");
			expect(await fs.readFile(testfilePath, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
		});
	});
});
