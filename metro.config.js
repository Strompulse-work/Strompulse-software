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

// Windows allows only about 8,000 open files per program, and the bundler reads its saved files
// all at once ("EMFILE: too many open files"). Let a limited number through at a time.
const MAX_OPEN = 200;
let open = 0;
const waiting = [];
const limited = (fn) => async (...args) => {
  if (open >= MAX_OPEN) await new Promise((resolve) => waiting.push(resolve));
  else open++;
  try {
    return await fn(...args);
  } finally {
    // Hand the slot straight to the next in line, or free it
    if (waiting.length) waiting.shift()();
    else open--;
  }
};
if (Array.isArray(finalConfig.cacheStores)) {
  for (const store of finalConfig.cacheStores) {
    store.get = limited(store.get.bind(store));
    store.set = limited(store.set.bind(store));
  }
}

module.exports = finalConfig;