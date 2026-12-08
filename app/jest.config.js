module.exports = {
  // node preset: these tests cover the pure TS modules in lib/, no React Native runtime needed
  preset: 'jest-expo/node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  // web3.js pulls in ESM-only uuid through rpc-websockets
  transformIgnorePatterns: ['node_modules/(?!(uuid|rpc-websockets)/)'],
}
