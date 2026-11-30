const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('quantity and price units display the same groups and preserve their selections', async () => {
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.attributes = {};
      this.classList = { add() {} };
      this.value = '';
    }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener() {}
  }

  const elements = [];
  const modalParts = Object.fromEntries(
    ['modal-card', 'modal-title', 'modal-body', 'modal-cancel-button', 'modal-confirm-button']
      .map((name) => [`.${name}`, new Element('div')])
  );
  const overlay = new Element('div');
  overlay.querySelector = (selector) => modalParts[selector];
  const document = {
    addEventListener() {},
    createElement(tag) {
      const element = new Element(tag);
      elements.push(element);
      return element;
    },
    getElementById() {
      return { content: { firstElementChild: { cloneNode: () => overlay } } };
    },
    body: { appendChild() {} }
  };
  const window = {};
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'docs', 'ui', 'ui.js'), 'utf8'),
    { document, window, requestAnimationFrame() {} }
  );

  const units = [
    { id: 'cup', name: 'Cup', abbreviation: 'cup', group: 'Imperial' },
    { id: 'tsp', name: 'Teaspoon', abbreviation: 'tsp', group: 'Imperial' },
    { id: 'gram', name: 'Gram', abbreviation: 'g', group: 'Metric' },
    { id: 'old', name: 'Old Unit', group: 'Unavailable' }
  ];
  window.KaPUI.ShowDiscoveryItemModal({
    enableSuggestions: false,
    initialUnitOfMeasureId: 'tsp',
    priceEditor: { price: { amountCents: 100, quantity: 1, unitOfMeasureId: 'gram' }, history: [] },
    getUnitOfMeasures: async () => units
  });
  await new Promise(setImmediate);

  const quantity = elements.find((element) => element.attributes['aria-label'] === 'Unit of measure');
  const price = elements.find((element) => element.attributes['aria-label'] === 'Price basis unit');
  const groups = (select) => select.children.filter((child) => child.tag === 'optgroup').map((group) => ({
    label: group.label,
    units: group.children.map((option) => option.value)
  }));
  const expected = [
    { label: 'Imperial', units: ['cup', 'tsp'] },
    { label: 'Metric', units: ['gram'] },
    { label: 'Unavailable', units: ['old'] }
  ];
  assert.deepEqual(groups(quantity), expected);
  assert.deepEqual(groups(price), expected);
  assert.equal(quantity.children[1].children[1].selected, true);
  assert.equal(price.value, 'gram');
});
