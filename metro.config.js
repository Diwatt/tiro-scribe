const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

/**
 * Metro configuration for Expo
 * https://docs.expo.dev/guides/customizing-metro
 *
 * @type {import('metro-config').MetroConfig}
 */
const config = getDefaultConfig(__dirname);

// Pnpm workspace specific configuration
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

// Symlink support is built into @expo/metro-config since SDK 56.
config.resolver.unstable_enablePackageExports = true;

// Allow ONNX model files to be bundled as assets
config.resolver.assetExts.push('onnx', 'ort');

// Only wrap with Storybook when explicitly enabled
const isStorybookEnabled = process.env.STORYBOOK_ENABLED === 'true';

// The dev console ships only in dev bundling: production bundling (expo
// export, release native builds) blocks the route file entirely, so no dev
// tooling reaches the bundle (proved by pnpm proof:bundle). The dev overlay
// gate is blocked too, and the root layout's import of it resolves
// to an empty module instead - the mount point ships, the overlay never does.
// The scenario pack loader is gated the same way by EXPO_PUBLIC_SCENARIO_MODE:
// without the flag every scenario file is blocked, so a standard release
// bundle carries no scenario code, route or wiring at all.
const blockedModules = [];
if (process.env.NODE_ENV === 'production') {
    blockedModules.push(
        new RegExp('app/\\(dev\\)/dev-console\\.tsx$'),
        new RegExp('app/\\(dev\\)/dev-overlay\\.tsx$'),
    );
}
if (process.env.EXPO_PUBLIC_SCENARIO_MODE !== '1') {
    blockedModules.push(
        new RegExp('app/\\(dev\\)/scenario-loader\\.tsx$'),
        new RegExp('/src/Scenario/'),
        new RegExp('/src/State/Scenario/'),
        new RegExp('/src/Screen/Scenario/'),
        new RegExp('/src/ViewData/Scenario/'),
    );
}
if (blockedModules.length > 0) {
    config.resolver.blockList = blockedModules;
}
if (process.env.NODE_ENV === 'production') {
    config.resolver.resolveRequest = (context, moduleName, platform) => {
        if (
            !context.dev &&
            moduleName === './(dev)/dev-overlay' &&
            context.originModulePath.endsWith('app/_layout.tsx')
        ) {
            return { type: 'empty' };
        }

        return context.resolveRequest(context, moduleName, platform);
    };
}

if (isStorybookEnabled) {
    const { withStorybook } = require('@storybook/react-native/metro/withStorybook');
    module.exports = withStorybook(config, {
        enabled: true,
    });
} else {
    module.exports = config;
}
