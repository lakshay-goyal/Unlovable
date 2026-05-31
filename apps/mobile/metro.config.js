const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const resolverPath = path.resolve(__dirname, './scripts/nativewind-tailwind-v3-resolver.cjs');
require(resolverPath).install();

const nodeOptions = process.env.NODE_OPTIONS ?? '';
if (!nodeOptions.includes(resolverPath)) {
  process.env.NODE_OPTIONS = `${nodeOptions} --require ${resolverPath}`.trim();
}

const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

module.exports = withNativeWind(config, { input: './src/global.css' });
