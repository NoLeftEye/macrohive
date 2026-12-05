const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const directory = process.env.MACROHIVE_SETTINGS_TEST_DIR;
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = path.join(directory, 'project');
const file = path.join(directory, 'Macrohive.config.json');
const mode = process.env.MACROHIVE_SETTINGS_TEST_MODE;
const messages = path.join(directory, 'messages.json');
dialog.showErrorBox = (title, message) => fs.writeFileSync(messages, JSON.stringify({ title, message }));
if (mode === 'read-error') {
  const readFile = fs.readFileSync;
  fs.readFileSync = (name, ...args) => {
    if (name === file) throw Object.assign(new Error('lectura denegada'), { code: 'EACCES' });
    return readFile(name, ...args);
  };
}
if (mode === 'write-error') {
  const rename = fs.renameSync;
  fs.renameSync = (from, to) => {
    if (to === file) throw Object.assign(new Error('escritura denegada'), { code: 'EACCES' });
    return rename(from, to);
  };
}

app.on('browser-window-created', (_event, win) => {
  if (process.platform !== 'win32') win.hide();
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().includes('/index.html')) return;
    if (process.platform === 'win32' && !win.isVisible()) await new Promise((resolve) => win.once('show', resolve));
    const evaluate = (code) => win.webContents.executeJavaScript(code);
    const waitFor = async (condition) => {
      for (let i = 0; i < 100; i++) {
        if (await evaluate(condition)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Condición no satisfecha: ${condition}`);
    };
    try {
      await waitFor('!!document.querySelector("#pick")');
      const expected = mode === 'read' ? '#f0a123' : '#d90368';
      assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).appearance.colors.accent.color, expected);
      assert.equal(await evaluate('getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()'), expected);
      if (mode === 'corrupt') assert.match(JSON.parse(fs.readFileSync(messages)).title, /restablecida/);
      await evaluate('document.querySelector(\'[data-section="settings"]\').click()');
      assert.equal(await evaluate('document.querySelector(".settings-group").textContent'), 'Apariencia');
      assert.equal(await evaluate('document.querySelector("#accent-color").value'), expected);
      assert.equal(await evaluate('window.api.setAppearanceColor("accent", "red").then(() => false, () => true)'), true);
      assert.equal(await evaluate('window.api.setAppearanceColor("invalid", "#112233").then(() => false, () => true)'), true);
      assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).appearance.colors.accent.color, expected);
      if (mode === 'read') {
        const colors = JSON.parse(fs.readFileSync(file, 'utf8')).appearance.colors;
        assert.deepEqual(colors.background, { color: '#f4e8db', textColor: '#000000' });
        assert.deepEqual(colors.secondary, { color: '#f0a123', textColor: '#000000' });
        assert.deepEqual(colors.success, { color: '#112233', textColor: '#ffffff' });
        assert.equal(await evaluate('getComputedStyle(document.body).color'), 'rgb(0, 0, 0)');
      }
      if (mode === 'write-error') {
        await evaluate(`(() => {
          const input = document.querySelector('#accent-color');
          input.value = '#f0a123';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        return;
      }
      if (mode === 'write') {
        await evaluate(`(() => {
          const input = document.querySelector('#accent-color');
          input.value = '#f0a123';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await waitFor('!document.querySelector("#accent-color").disabled');
        assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).appearance.colors.accent,
          { color: '#f0a123', textColor: '#000000' });
        assert.equal(await evaluate('getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()'), '#f0a123');
        await evaluate('document.querySelector(\'[data-section="source"]\').click()');
        assert.equal(await evaluate('getComputedStyle(document.querySelector("#pick")).backgroundColor'), 'rgb(240, 161, 35)');
        assert.equal(await evaluate('getComputedStyle(document.querySelector("#pick")).color'), 'rgb(0, 0, 0)');
        assert.deepEqual(await evaluate(`(() => {
          const bar = document.createElement('footer');
          bar.id = 'statusbar';
          document.body.append(bar);
          const result = [getComputedStyle(bar).backgroundColor, getComputedStyle(bar).color];
          bar.remove();
          return result;
        })()`), ['rgb(240, 161, 35)', 'rgb(0, 0, 0)']);
        await evaluate('document.querySelector(\'[data-section="settings"]\').click()');
        assert.equal(await evaluate('document.querySelector("#accent-color").value'), '#f0a123');
        await evaluate(`(() => {
          const input = document.querySelector('#accent-color');
          input.value = '#112233';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await waitFor('!document.querySelector("#accent-color").disabled');
        assert.equal(await evaluate('getComputedStyle(document.documentElement).getPropertyValue("--accent-text").trim()'), '#ffffff');
        await evaluate(`(() => {
          const input = document.querySelector('#accent-color');
          input.value = '#f0a123';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await waitFor('!document.querySelector("#accent-color").disabled');
        for (const [id, value, text] of [
          ['background', '#f4e8db', '#000000'],
          ['secondary', '#f0a123', '#000000'],
          ['success', '#112233', '#ffffff'],
        ]) {
          await evaluate(`(() => {
            const input = document.querySelector('#${id}-color');
            input.value = '${value}';
            input.dispatchEvent(new Event('change', { bubbles: true }));
          })()`);
          await waitFor(`!document.querySelector("#${id}-color").disabled`);
          assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).appearance.colors[id], { color: value, textColor: text });
        }
        assert.equal(await evaluate('getComputedStyle(document.body).backgroundColor'), 'rgb(244, 232, 219)');
        assert.equal(await evaluate('getComputedStyle(document.body).color'), 'rgb(0, 0, 0)');
        assert.equal(await evaluate('document.querySelector("#background-color").value'), '#f4e8db');
        assert.equal(await evaluate('document.querySelector(\'[data-color-value="background"]\').textContent'), '#F4E8DB');
        assert.equal(await evaluate('getComputedStyle(document.querySelector(\'[data-role="secondary"]\')).color'), 'rgb(0, 0, 0)');
        assert.equal(await evaluate('getComputedStyle(document.querySelector(\'[data-role="success"]\')).color'), 'rgb(255, 255, 255)');
        assert.deepEqual(await evaluate(`(() => {
          const button = document.createElement('button');
          button.className = 'secondary';
          const result = document.createElement('div');
          result.className = 'api-result ok';
          document.body.append(button, result);
          const styles = [button, result].map(element => [
            getComputedStyle(element).backgroundColor, getComputedStyle(element).color
          ]);
          button.remove(); result.remove();
          return styles;
        })()`), [['rgb(240, 161, 35)', 'rgb(0, 0, 0)'], ['rgb(17, 34, 51)', 'rgb(255, 255, 255)']]);
      }
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});
require('../../src/main');
