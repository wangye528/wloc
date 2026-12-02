import test from 'node:test';
import assert from 'node:assert/strict';
import { generatedFiles } from '../../scripts/configure.mjs';

test('模块、Scripting 与 Worker 共用单独配置的 HTTPS 管理地址', async () => {
  const { config, settingsApiUrl, files } = await generatedFiles();
  assert.equal(settingsApiUrl, config.settingsApiUrl);
  assert.equal(new URL(settingsApiUrl).protocol, 'https:');
  for (const name of ['modules/wloc.sgmodule', 'modules/wloc.conf', 'modules/wloc.lpx', 'modules/wloc.stoverride', 'modules/wloc.module']) {
    const content = files.get(name);
    assert.ok(content.includes(new URL(settingsApiUrl).hostname), `${name} includes management host`);
    assert.ok(content.includes('gs-loc'), `${name} preserves legacy Apple handling`);
    const settingsRule = content.replaceAll('\\/', '/').split(String.fromCharCode(10)).find(line => line.includes('wloc-settings/save'));
    assert.ok(settingsRule, `${name} contains a settings rule`);
    assert.ok(!settingsRule.includes('https?:'), `${name} does not allow HTTP downgrade`);
  }
  assert.ok(files.get('scripting/WLOC/constants.ts').includes(`DEFAULT_SAVE_API = "${settingsApiUrl}"`));
  assert.ok(files.get('worker/src/project.js').includes(`SETTINGS_API_URL = "${settingsApiUrl}"`));
});

test('Stash output has one MITM host per real YAML list line', async () => {
  const { config, files } = await generatedFiles();
  const text = files.get('modules/wloc.stoverride');
  assert.ok(!text.includes(String.fromCharCode(92, 110)));
  const hosts = text.split('  script:')[0].split(String.fromCharCode(10)).filter(line => line.trimStart().startsWith('- '));
  assert.ok(hosts.includes(`    - "${new URL(config.settingsApiUrl).hostname}"`));
  assert.ok(hosts.every(line => line.trim().startsWith('- "')));
});
