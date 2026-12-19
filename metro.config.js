// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Bundle the SQLite puzzle database and the Stockfish engine page and license as assets.
config.resolver.assetExts.push('db', 'html', 'txt');

module.exports = config;
