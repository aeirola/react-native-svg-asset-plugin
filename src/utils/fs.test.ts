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

		it("rejects moving a file onto itself without deleting it", async ({
			testfilePath,
		}) => {
			await expect(fsUtils.move(testfilePath, testfilePath)).rejects.toThrow();
			expect(await fs.readFile(testfilePath, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
		});

		it("reports a missing source", async ({ nonexistingFilePath }) => {
			await expect(
				fsUtils.move(nonexistingFilePath, `${nonexistingFilePath}-dest`),
			).rejects.toMatchObject({ code: "ENOENT" });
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

		it("rejects overwriting a directory with a file", async ({
			testfilePath,
		}) => {
			const destinationDir = path.join(
				path.dirname(testfilePath),
				"destination",
			);
			await fs.mkdir(destinationDir);
			await fs.writeFile(path.join(destinationDir, "keep"), "existing");

			await expect(
				fsUtils.move(testfilePath, destinationDir),
			).rejects.toThrow();

			expect(await fs.readFile(path.join(destinationDir, "keep"), "utf8")).toBe(
				"existing",
			);
		});

		it("propagates rename errors other than EXDEV", async ({
			testfilePath,
		}) => {
			vi.mocked(fs.rename).mockRejectedValueOnce(
				Object.assign(new Error("permission denied"), { code: "EACCES" }),
			);

			await expect(
				fsUtils.move(testfilePath, `${testfilePath}-dest`),
			).rejects.toMatchObject({
				code: "EACCES",
			});
			expect(await fs.readFile(testfilePath, "utf8")).toBe(
				"Empty file for testing fs functions",
			);
		});
	});
});
