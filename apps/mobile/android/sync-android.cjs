'use strict';

const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const cliPackage = require.resolve('@capacitor/cli/package.json');
const cliRequire = createRequire(cliPackage);
const tarPath = cliRequire.resolve('tar');
const tar = cliRequire('tar');

// Capacitor 6 imports tar.default; the maintained tar 7 override exports extract by name.
// Adapt this process only; leave node_modules and the lockfile unchanged.
if (!tar.default && typeof tar.extract === 'function') {
  const named = { ...tar };
  require.cache[tarPath].exports = { ...named, default: named };
}

const webDir = resolve(process.argv[2]);
const configModule = cliRequire('./dist/config');
const loadConfig = configModule.loadConfig;
configModule.loadConfig = async (...args) => {
  const config = await loadConfig(...args);
  config.app.webDirAbs = webDir;
  return config;
};

process.argv = [process.execPath, cliRequire.resolve('./bin/capacitor'), 'sync', 'android'];
require(process.argv[1]);
