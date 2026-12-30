/* Chooses files in the real visualize-chart-type.js, on a small fake page. */

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const SCRIPT = path.join(__dirname, '../../assets/js/modules/visualize-chart-type.js');

/* Returns what the page did after the file was chosen. */
function choose(filename) {
  const result = { alerts: [], preview: null, accept: null };
  const input = { files: [{ name: filename }], value: 'C:\\fakepath\\' + filename };
  let change;
  const field = {
    attr(name, value) { result[name] = value; return field; },
    on(event, handler) { change = handler; return field; },
    val: () => input.value
  };
  const image = { attr(name, value) { result.preview = value; } };
  const $ = target => (typeof target === 'string' ? { find: () => image } : field);
  let module;

  vm.runInNewContext(fs.readFileSync(SCRIPT, 'utf8'), {
    alert: message => result.alerts.push(message),
    ckan: { module: (name, create) => { module = create($); } },
    FileReader: function() {
      this.readAsDataURL = file => this.onload({ target: { result: 'data of ' + file.name } });
    }
  });
  module.options = { type: 'bar' };
  module.el = { find: () => field };
  module.initialize();
  change.call(input, {});
  return result;
}

for (const name of ['icon.png', 'icon.jpg', 'icon.jpeg', 'ICON.PNG']) {
  test(name + ' is previewed', () => {
    const page = choose(name);
    assert.strictEqual(page.preview, 'data of ' + name);
    assert.deepStrictEqual(page.alerts, []);
  });
}

for (const name of ['icon.svg', 'icon.gif', 'notes.txt']) {
  test(name + ' gives a message and no preview', () => {
    const page = choose(name);
    assert.strictEqual(page.preview, null);
    assert.deepStrictEqual(page.alerts, ['You must provide an image in PNG or JPEG format.']);
  });
}

test('the file dialog offers PNG and JPEG only', () => {
  assert.strictEqual(choose('icon.png').accept, 'image/png,image/jpeg');
});
