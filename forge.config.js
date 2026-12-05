const path = require('path');

const windowsIcon = path.join(__dirname, 'assets', 'Macrohive.ico');

module.exports = {
  packagerConfig: {
    asar: { unpack: '**/*.node' },
    name: 'Macrohive',
    ...(process.platform === 'win32' ? { icon: windowsIcon } : {}),
  },
  makers: [
    { name: '@electron-forge/maker-squirrel', config: { setupIcon: windowsIcon } },
    { name: '@electron-forge/maker-zip', platforms: ['darwin', 'linux'] },
    { name: '@electron-forge/maker-deb', config: {} },
    { name: '@electron-forge/maker-rpm', config: {} },
  ],
};
