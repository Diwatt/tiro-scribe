export default {
    preset: 'jest-expo',
    rootDir: '.',
    testMatch: ['**/__tests__/**/*.test.{ts,tsx}', '**/*.test.{ts,tsx}'],
    transform: {
        '^.+\\.[jt]sx?$': ['babel-jest', { configFile: '../../babel.config.js' }],
    },
    transformIgnorePatterns: [
        'node_modules/(?!(.*react-native.*|@react-native|@react-native/.*|@react-native/js-polyfills|@react-native/js-polyfills/.*|@react-native-community|expo|expo-modules-core|@expo|@expo/.*))/',
    ],
    moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
    collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
    testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
};
