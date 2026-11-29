const path = require('path');
const fs = require('fs');
const { getDefaultConfig } = require('expo/metro-config');
const { withTamagui } = require('@tamagui/metro-plugin');

const config = getDefaultConfig(__dirname);

// Native-only modules swapped for stand-ins when bundling for web (browser preview only)
const WEB_STUBS = {
  'react-native-maps': path.resolve(__dirname, 'src/web-stubs/react-native-maps.tsx'),
};
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && WEB_STUBS[moduleName]) {
    return { type: 'sourceFile', filePath: WEB_STUBS[moduleName] };
  }
  return (defaultResolve || context.resolveRequest)(context, moduleName, platform);
};

const finalConfig = withTamagui(config, {
  components: ['tamagui'],
  config: './tamagui.config.ts',
  outputCSS: './tamagui.css',
});

// phosphor-react-native points to src/index.tsx, which isn't included in the package,
// so load its compiled files instead. Added AFTER withTamagui so nothing replaces it.
const PHOSPHOR_ENTRY = path.join(__dirname, 'node_modules', 'phosphor-react-native', 'lib', 'commonjs', 'index.js');
const tamaguiResolve = finalConfig.resolver.resolveRequest;
finalConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'phosphor-react-native' && fs.existsSync(PHOSPHOR_ENTRY)) {
    return { type: 'sourceFile', filePath: PHOSPHOR_ENTRY };
  }
  return (tamaguiResolve || context.resolveRequest)(context, moduleName, platform);
};

module.exports = finalConfig;