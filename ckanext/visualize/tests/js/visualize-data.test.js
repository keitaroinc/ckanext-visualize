/* Drags columns in the real visualize-data.js, on a small fake page.

Run with: node --test ckanext/visualize/tests/js/visualize-data.test.js */

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'assets/js/modules/visualize-data.js');
const TEMPLATE = path.join(ROOT, 'templates/snippets/visualize_view_show.html');

const COLUMNS = { Region: 'text', Amount: 'numeric', Day: 'timestamp' };
const ROWS = [
  { _id: 1, Region: 'North', Amount: '5', Day: '2025-01-01T00:00:00' },
  { _id: 2, Region: 'South', Amount: '7', Day: '2025-01-02T00:00:00' }
];

/* The page after the module has loaded its data. */
function openPage() {
  const template = fs.readFileSync(TEMPLATE, 'utf8');
  const elements = {};
  const dropZones = {};
  const lists = { 'x-axis': [], 'y-axis': [], 'color-attr': [] };

  // An element that remembers its classes. They start as in the template.
  function element(selector) {
    if (!elements[selector]) {
      const name = selector.replace(/^[.#]/, '');
      const found = template.match(new RegExp('class="(' + name + '(?: [^"]*)?)"'));
      const classes = new Set(found ? found[1].split(' ') : []);
      const self = {
        classes,
        addClass(value) { classes.add(value); return self; },
        removeClass(value) { classes.delete(value); return self; },
        find: () => ({ length: (lists[name.replace('-list', '')] || []).length }),
        attr: () => self, val: () => self, on: () => self, width: () => 1000
      };
      elements[selector] = self;
    }
    return elements[selector];
  }

  function $(target) {
    if (typeof target === 'string') return element(target);
    if (target && target.attributes) {
      return { attr: name => target.attributes[name], remove() {} };
    }
    return element('document');
  }
  $.each = (list, callback) =>
    Object.keys(list).forEach(key => callback(Array.isArray(list) ? Number(key) : key, list[key]));
  $.extend = Object.assign;
  $.when = (...results) => ({ done: callback => callback(...results) });

  let module;
  const window = { ckan: { SITE_ROOT: '' }, navigator: { userAgent: 'node' } };
  vm.runInNewContext(fs.readFileSync(SCRIPT, 'utf8'), {
    window, $,
    ckan: { module: (name, factory) => { module = factory($); } },
    document: { getElementById: id => ({ id, getContext: () => ({}) }) },
    Chart: class { destroy() {} update() {} },
    Sortable: { create: (el, options) => { dropZones[el.id] = options; } },
    recline: { Backend: { Ckan: {
      fetch: () => ({ fields: Object.keys(COLUMNS).map(id => ({ id })) }),
      query: () => ({ hits: ROWS })
    } } }
  });
  module.sandbox = { client: { endpoint: '' } };
  module.options = {
    resourceId: 'test', resourceView: {}, colorPalette: ['#332288'],
    barChartIcon: '/base/images/a.png', lineChartIcon: '/base/images/b.png',
    pointChartIcon: '/base/images/c.png'
  };
  module.initialize();

  const pill = column => ({
    attributes: { 'data-column': column, 'data-column-type': COLUMNS[column] }
  });
  return {
    drop(column, zone) {
      lists[zone].push(column);
      dropZones[zone].onAdd({ item: pill(column), to: { attributes: { id: zone } } });
    },
    takeAway(column, zone) {
      lists[zone].pop();
      dropZones[zone].onRemove({ item: pill(column), from: { attributes: { id: zone } } });
    },
    // What the visitor sees
    visible: () => ['chart-container', 'no-chart-container', 'chart-unsupported']
      .filter(name => !element('.' + name).classes.has('d-none'))
  };
}

test('an empty page shows the illustration, without a message', () => {
  assert.deepStrictEqual(openPage().visible(), ['no-chart-container']);
});

test('dropping columns shows the chart only', () => {
  const page = openPage();
  page.drop('Region', 'x-axis');
  page.drop('Amount', 'y-axis');
  assert.deepStrictEqual(page.visible(), ['chart-container']);
});

test('a combination that is not supported shows the message instead of the chart', () => {
  const page = openPage();
  page.drop('Region', 'x-axis');
  page.drop('Day', 'y-axis');
  assert.deepStrictEqual(page.visible(), ['no-chart-container', 'chart-unsupported']);
});

test('taking all columns away brings the illustration back', () => {
  const page = openPage();
  page.drop('Region', 'x-axis');
  page.takeAway('Region', 'x-axis');
  assert.deepStrictEqual(page.visible(), ['no-chart-container']);

  page.drop('Amount', 'y-axis');
  page.takeAway('Amount', 'y-axis');
  assert.deepStrictEqual(page.visible(), ['no-chart-container']);
});
