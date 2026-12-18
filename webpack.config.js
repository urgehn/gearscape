// The standalone build. One run of webpack emits three bundles into dist/, the
// layout the packaged app and the dev launcher both load from:
//   dist/main/index.js      the main process (entry; package.json.main)
//   dist/preload/index.js   the sandbox bridge
//   dist/renderer/index.html the page, with its hashed script and assets
// The main process resolves the other two by __dirname, so the same paths hold
// unpacked in development and inside app.asar.
//
// This replaces Electron Forge's plugin-webpack (which built .webpack/ and
// injected the MAIN_WINDOW_*_WEBPACK_ENTRY globals). The module rules and the
// BUILD_STAMP DefinePlugin are the same ones the Forge configs used.
const path = require('node:path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const buildStamp = require('./webpack.build.js');

// webpack 5.114's built-in default minimizer drops an argument when it minifies
// plainText() (src/shared/setup/wikitext.js), which breaks every data handler in
// the built main process. Terser is forced on all three bundles; test/build/
// minify.test.js guards it.
const optimization = { minimizer: [new TerserPlugin()] };

// The two window-icon files, copied next to the main bundle under their own
// names; the main process joins the name the import gives to __dirname.
const iconRule = {
  test: /\.(?:ico|png)$/,
  type: 'asset/resource',
  generator: { filename: '[name][ext]' },
};

// The page's images. 'asset/resource' always writes a file the page then asks
// for; plain 'asset' would inline a small image into the script.
const rendererRules = [
  {
    test: /\.css$/,
    use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
  },
  {
    // RuneLite's boss icons (assets/boss-icons), taken as one context of their
    // folder: each copied into a folder of its own, under its own name.
    test: /[\\/]boss-icons[\\/][^\\/]+\.png$/,
    type: 'asset/resource',
    generator: { filename: 'assets/boss-icons/[name][ext]' },
  },
  {
    // The logo images.
    test: /\.png$/,
    exclude: /[\\/]boss-icons[\\/]/,
    type: 'asset/resource',
    generator: { filename: 'assets/[name][ext]' },
  },
];

const mainConfig = {
  name: 'main',
  target: 'electron-main',
  entry: './src/main/index.js',
  // A separate source-map file works under the production Content Security
  // Policy; eval-based maps would need 'unsafe-eval'.
  devtool: 'source-map',
  output: {
    path: path.resolve(__dirname, 'dist/main'),
    filename: 'index.js',
    clean: true,
  },
  // Keep the real Node __dirname (the directory of dist/main/index.js) so the
  // resolver below works identically unpacked and inside app.asar.
  node: { __dirname: false, __filename: false },
  // electron is always external; electron-updater loads at runtime from the
  // packaged prod node_modules (electron-builder copies prod deps into the
  // asar), rather than bundling its fragile dependency tree.
  externals: {
    electron: 'commonjs2 electron',
    'electron-updater': 'commonjs2 electron-updater',
  },
  plugins: [buildStamp()],
  module: { rules: [iconRule] },
  optimization,
};

const preloadConfig = {
  name: 'preload',
  target: 'electron-preload',
  entry: './src/preload.js',
  devtool: 'source-map',
  output: {
    path: path.resolve(__dirname, 'dist/preload'),
    filename: 'index.js',
    clean: true,
  },
  plugins: [buildStamp()],
  optimization,
};

const rendererConfig = {
  name: 'renderer',
  target: 'web',
  entry: './src/renderer/index.js',
  devtool: 'source-map',
  output: {
    path: path.resolve(__dirname, 'dist/renderer'),
    filename: '[name].[contenthash].js',
    assetModuleFilename: 'assets/[name][ext]',
    // Relative, so the page loads its script and assets over file:// when packaged.
    publicPath: './',
    clean: true,
  },
  plugins: [
    buildStamp(),
    new HtmlWebpackPlugin({ template: './src/index.html', minify: false }),
  ],
  module: { rules: rendererRules },
  optimization,
};

module.exports = [mainConfig, preloadConfig, rendererConfig];
