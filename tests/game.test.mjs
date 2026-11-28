import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function readText(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

function assertFileExists(relPath) {
  const fullPath = path.join(rootDir, relPath);
  assert.ok(fs.existsSync(fullPath), `Missing asset: ${relPath}`);
  assert.ok(fs.statSync(fullPath).size > 0, `Empty asset: ${relPath}`);
}

test('index.html loads all game scripts and contains main UI containers', () => {
  const html = readText('index.html');
  const requiredScripts = [
    'gl-matrix-min.js',
    'cytoscape.min.js',
    'js/AudioManager.js',
    'js/main.js',
    'js/WaveManager.js',
    'js/mouse.js',
    'js/tower.js',
    'js/projectile.js',
    'js/GameRenderer.js',
    'js/game.js',
  ];
  for (const script of requiredScripts) {
    assert.ok(html.includes(script), `index.html missing script: ${script}`);
    assertFileExists(script);
  }
  for (const id of ['main-menu', 'level-grid', 'game-canvas', 'tower-list', 'skills-overlay', 'shop-overlay']) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing element #${id}`);
  }
});

test('all configured levels exist and contain valid Tiled map data', () => {
  const mainJs = readText('js/main.js');
  const mapMatches = [...mainJs.matchAll(/path\s*:\s*'(maps\/[^']+\.json)'/g)].map((m) => m[1]);
  assert.ok(mapMatches.length >= 9, `Expected at least 9 levels, found ${mapMatches.length}`);

  for (const mapPath of mapMatches) {
    assertFileExists(mapPath);
    const mapData = JSON.parse(readText(mapPath));
    assert.ok(Array.isArray(mapData.layers) && mapData.layers.length > 0, `Map has no layers: ${mapPath}`);
    assert.ok(Array.isArray(mapData.tilesets) && mapData.tilesets.length > 0, `Map has no tilesets: ${mapPath}`);
  }
});

test('all mouse enemy spritesheets, sound effects, and shaders exist', () => {
  const mainJs = readText('js/main.js');
  const sprites = [...mainJs.matchAll(/'(public\/images\/anim\/[^']+\.png)'/g)].map((m) => m[1]);
  assert.ok(sprites.length >= 3, 'Expected mouse animation spritesheets in main.js');
  for (const sprite of sprites) {
    assertFileExists(sprite);
  }

  const sounds = [...mainJs.matchAll(/'(public\/sounds\/[^']+\.mp3)'/g)].map((m) => m[1]);
  assert.ok(sounds.length >= 6, 'Expected 6 sound effects in main.js');
  for (const sound of sounds) {
    assertFileExists(sound);
  }

  const shaders = [...mainJs.matchAll(/'(shaders\/[^']+\.(?:vert|frag))'/g)].map((m) => m[1]);
  assert.ok(shaders.length >= 10, 'Expected GLSL shaders in main.js');
  for (const shader of shaders) {
    assertFileExists(shader);
  }

  assertFileExists('public/images/fish_paused.png');
  assertFileExists('public/images/forest_demo_terrain.png');
  assertFileExists('public/images/forest_demo_objects.png');
});

test('mouse.js configures multi-frame spritesheet animation', () => {
  const mouseJs = readText('js/mouse.js');
  assert.match(mouseJs, /ANIMATION_CONFIG/);
  assert.match(mouseJs, /framesPerDirection/);
  assert.match(mouseJs, /updateAnimationDirection/);
});

test('css/style.css contains mobile HUD wrapping and 16px select rules', () => {
  const css = readText('css/style.css');
  assert.match(css, /\.ui-top-container[\s\S]*flex-wrap:\s*wrap/);
  assert.match(css, /\.setting-item select[\s\S]*font-size:\s*16px/);
});
