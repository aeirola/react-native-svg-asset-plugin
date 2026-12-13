const path = require("node:path");

const ROOT_PATH = path.resolve(__dirname, "bundles");

module.exports = {
	cacheStores: [],
	maxWorkers: 1,
	projectRoot: ROOT_PATH,
	reporter: { update() {} },
	watchFolders: [
		ROOT_PATH,
		path.resolve(__dirname, "..", "node_modules", "metro", "src"),
		path.resolve(__dirname, "..", "node_modules", "metro-runtime", "src"),
	],
	resolver: {
		useWatchman: false,
	},
	transformer: {
		assetPlugins: [path.resolve(__dirname, "..", "lib")],
		assetRegistryPath: path.join(ROOT_PATH, "AssetRegistry.js"),
		enableBabelRCLookup: false,
		enableBabelRuntime: false,
	},
};
