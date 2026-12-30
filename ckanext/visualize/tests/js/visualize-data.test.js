/* Drags columns in the real visualize-data.js, on a small fake page.

Run with: node --test ckanext/visualize/tests/js/visualize-data.test.js */

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'assets/js/modules/visualize-data.js');
const Chart = require(path.join(ROOT, 'assets/js/vendor/chart.bundle.js'));
const TEMPLATE = path.join(ROOT, 'templates/snippets/visualize_view_show.html');

const COLUMNS = { Region: 'text', Amount: 'numeric', Day: 'timestamp' };
const ROWS = [
  { _id: 1, Region: 'North', Amount: '5', Day: '2025-01-01T00:00:00' },
  { _id: 2, Region: 'South', Amount: '7', Day: '2025-01-02T00:00:00' }
];

// The real Chart.js draws on a canvas that does nothing, 1200 pixels wide
Chart.defaults.global.responsive = false;
Chart.defaults.global.animation = false;
const canvas = { width: 1200, height: 500, style: {} };
canvas.getContext = () => new Proxy({ canvas }, {
  get: (target, name) => target[name] ||
    (name === 'measureText' ? text => ({ width: String(text).length * 6 }) : () => {}),
});

/* The page after the module has loaded its data. */
function openPage(rows = ROWS) {
  let chart;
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
    document: { getElementById: id => ({ id, getContext: canvas.getContext }) },
    Chart: function(...args) { chart = new Chart(...args); return chart; },
    Sortable: { create: (el, options) => { dropZones[el.id] = options; } },
    recline: { Backend: { Ckan: {
      fetch: () => ({ fields: Object.keys(COLUMNS).map(id => ({ id })) }),
      query: () => ({ hits: rows })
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
    // The labels under the chart
    xLabels: () => chart.scales['x-axis-0']._ticksToDraw.map(tick => tick.label),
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

/* The labels under a line chart with these values on the x-axis. */
function lineChartLabels(days) {
  const page = openPage(days.map((Day, i) => (
    { _id: i, Region: 'North', Amount: '5', Day })));
  page.drop('Day', 'x-axis');
  page.drop('Amount', 'y-axis');
  return page.xLabels();
}
const day = (number, time = '00:00:00') => `2025-01-${String(number).padStart(2, '0')}T${time}`;
const range = (length, callback) => Array.from({ length }, (_, i) => callback(i));

// How the DataStore sends midnight: up to CKAN 2.11, from CKAN 2.12, and in a date column
for (const midnight of ['T00:00:00', 'T00:00:00.000', '']) {
  test(`a line chart of ten days like 2025-01-01${midnight} shows days, not hours`, () => {
    const days = range(10, i => day(i + 1).replace('T00:00:00', midnight));
    assert.deepStrictEqual(lineChartLabels(days), ['Jan 1', 'Jan 3', 'Jan 5', 'Jan 7', 'Jan 9']);
  });
}

test('a line chart of two days shows days', () => {
  assert.deepStrictEqual(lineChartLabels([day(1), day(2)]), ['Jan 1', 'Jan 2']);
});

test('hours over several days are shown with their date', () => {
  const labels = lineChartLabels(['00', '06', '12', '18'].flatMap(hour =>
    [1, 2, 3].map(number => day(number, hour + ':00:00'))).sort());
  assert.strictEqual(labels[0], 'Jan 1, 12AM');
  labels.forEach(label => assert.match(label, /^Jan [123], \d+[AP]M$/));
});

test('a few hours on one day are still shown as times', () => {
  const labels = lineChartLabels(range(5, i => day(1, `0${i + 1}:00:00`)));
  labels.forEach(label => assert.match(label, /^\d+:\d\d am$/));
});

test('months are still shown as before', () => {
  assert.deepStrictEqual(lineChartLabels(['2020-01-01T00:00:00', '2022-01-01T00:00:00']).slice(0, 2),
    ['Jan 2020', 'Apr 2020']);
});
