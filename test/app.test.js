const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function createAppContext(today = '2026-11-10') {
  const fixedTime = `${today}T12:00:00`;
  const documentListeners = {};
  class FixedDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [fixedTime]));
    }

    static now() {
      return new Date(fixedTime).getTime();
    }
  }

  const context = {
    Date: FixedDate,
    document: {
      addEventListener(type, listener) { documentListeners[type] = listener; },
      getElementById() { return null; },
      querySelector() { return null; }
    },
    documentListeners,
    confirm() { return true; },
    window: { addEventListener() {} },
    navigator: { onLine: true },
    setInterval() { return 1; },
    clearInterval() {},
    console
  };
  vm.createContext(context);
  vm.runInContext(appSource, context);
  return context;
}

function setData(context, { customers = [], entries = [], payments = [], deliveryRecords = [], expenses = [] } = {}) {
  context.testData = { customers, entries, payments, deliveryRecords, expenses };
  vm.runInContext('state.customers = testData.customers; state.entries = testData.entries; state.payments = testData.payments; state.deliveryRecords = testData.deliveryRecords; state.expenses = testData.expenses;', context);
}

function readData(context, expression) {
  return JSON.parse(vm.runInContext(`JSON.stringify(${expression})`, context));
}

async function submitCustomer(context, fields, customerId = '') {
  context.HTMLFormElement = class HTMLFormElement {};
  context.FormData = class FormData {
    constructor(form) {
      this.values = form.values;
    }

    entries() {
      return Object.entries(this.values);
    }

    getAll(name) {
      const value = this.values[name];
      return Array.isArray(value) ? value : value === undefined ? [] : [value];
    }
  };
  const form = Object.create(context.HTMLFormElement.prototype);
  form.dataset = { form: 'customer', customerId };
  form.values = fields;
  form.querySelector = () => ({ textContent: '', disabled: false });
  const event = { target: form, preventDefault() {} };
  await context.documentListeners.submit(event);
}

test('deleting a customer also removes its ledger records', async () => {
  const context = createAppContext();
  setData(context, {
    customers: [{ id: 'remove-me' }, { id: 'keep-me' }],
    deliveryRecords: [{ id: 'historical-delivery', customerId: 'remove-me', customerName: 'Old Name', date: '2026-11-09', shift: 'morning' }],
    entries: [
      { id: 'removed-entry', customerId: 'remove-me' },
      { id: 'kept-entry', customerId: 'keep-me' }
    ],
    payments: [
      { id: 'removed-payment', customerId: 'remove-me' },
      { id: 'kept-payment', customerId: 'keep-me' }
    ]
  });
  vm.runInContext('state.selectedCustomerId = "remove-me"', context);

  await context.documentListeners.click({
    target: {
      closest() {
        return { dataset: { action: 'delete-customer', id: 'remove-me' } };
      }
    }
  });

  assert.deepEqual(readData(context, 'state.customers.map((customer) => customer.id)'), ['keep-me']);
  assert.deepEqual(readData(context, 'state.entries.map((entry) => entry.id)'), ['kept-entry']);
  assert.deepEqual(readData(context, 'state.payments.map((payment) => payment.id)'), ['kept-payment']);
  assert.equal(readData(context, 'state.deliveryRecords[0].customerName'), 'Old Name');
  assert.equal(readData(context, 'state.selectedCustomerId'), '');
});

test('main navigation contains only the five core sections and opens the delivery module first', () => {
  const context = createAppContext();
  const nav = { innerHTML: '' };
  context.document.getElementById = (id) => id === 'main-nav' ? nav : null;

  vm.runInContext('renderNav()', context);

  const labels = readData(context, 'NAV_ITEMS.map((item) => item.label)');
  assert.deepEqual(labels, ['दूध डिलीवरी', 'ग्राहक प्रबंधन', 'ग्राहक हिसाब-किताब', 'बिज़नेस खर्च', 'बिज़नेस रिपोर्ट']);
  assert.equal((nav.innerHTML.match(/class="nav-item/g) || []).length, 5);
  assert.equal((nav.innerHTML.match(/class="nav-group-heading"/g) || []).length, 2);
  assert.equal(readData(context, 'state.page'), 'delivery');

  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /global-search|online-status|quick-add-milk/);
});

test('customer account keeps payment entry and history inside its main section', () => {
  const context = createAppContext();
  setData(context, {
    customers: [{ id: 'DINKA-C001', name: 'Asha Devi', area: 'Parsauni', status: 'active' }],
    entries: [{ id: 'm1', customerId: 'DINKA-C001', date: '2026-11-10', shift: 'morning', litres: 2, amount: 100 }],
    payments: [
      { id: 'p1', customerId: 'DINKA-C001', date: '2026-11-11', amount: 30, type: 'payment', method: 'UPI' },
      { id: 'p2', customerId: 'DINKA-C001', date: '2026-11-12', amount: 20, type: 'advance', method: 'कैश', referenceId: 'TX-1' }
    ]
  });

  const html = readData(context, 'renderLedgerPage()');
  assert.match(html, /ग्राहक हिसाब-किताब/);
  assert.match(html, /data-form="payment"/);
  assert.match(html, /प्राप्त भुगतान/);
  assert.match(html, /एडवांस/);
  assert.match(html, /₹50 बाकी/);
  assert.match(html, /भुगतान इतिहास/);
  assert.match(html, /TX-1/);
});

test('backup restore rejects malformed payloads before changing app data', () => {
  const context = createAppContext();
  assert.equal(readData(context, 'validateBackupPayload({version:2,customers:[],entries:[],payments:[],expenses:[],activities:[],deliveryRecords:[]})'), '');
  assert.match(readData(context, 'validateBackupPayload({version:99,customers:[]})'), /संस्करण/);
  assert.match(readData(context, 'validateBackupPayload({customers:{}})'), /customers/);
  assert.match(readData(context, 'validateBackupPayload({customers:[null]})'), /अमान्य रिकॉर्ड/);
  assert.match(readData(context, 'validateBackupPayload({customers:[],settings:"invalid"})'), /सेटिंग्स/);
});

test('customer account accepts valid payments and rejects zero or negative amounts', async () => {
  const context = createAppContext();
  setData(context, { customers: [{ id: 'DINKA-C001', name: 'Asha Devi' }] });
  context.HTMLFormElement = class HTMLFormElement {};
  context.FormData = class FormData {
    constructor(form) {
      this.values = form.values;
    }

    entries() {
      return Object.entries(this.values);
    }
  };

  async function submitPayment(values) {
    const form = Object.create(context.HTMLFormElement.prototype);
    form.dataset = { form: 'payment' };
    form.values = values;
    form.reset = () => {};
    await context.documentListeners.submit({ target: form, preventDefault() {} });
  }

  await submitPayment({
    customerId: 'DINKA-C001',
    date: '2026-11-12',
    amount: '25',
    type: 'advance',
    method: 'UPI',
    referenceId: 'TX-25',
    note: 'Advance'
  });
  assert.equal(readData(context, 'state.payments.length'), 1);
  assert.equal(readData(context, 'state.payments[0].type'), 'advance');
  assert.equal(readData(context, 'state.payments[0].referenceId'), 'TX-25');

  await submitPayment({ customerId: 'DINKA-C001', amount: '0' });
  await submitPayment({ customerId: 'DINKA-C001', amount: '-5' });
  assert.equal(readData(context, 'state.payments.length'), 1);
});

test('new customers receive unique permanent DINKA IDs and valid rates', async () => {
  for (const rate of ['50', '50.5', '50.25']) {
    const context = createAppContext();
    await submitCustomer(context, {
      name: 'Amit Kumar',
      mobile: '98765 43210',
      area: 'Parsauni',
      startDate: '2026-11-10',
      quantity: '2',
      rate,
      shift: 'morning',
      schedule: 'daily',
      status: 'active'
    });
    const customer = readData(context, 'state.customers[0]');
    assert.equal(customer.id, 'DINKA-C001');
    assert.equal(customer.rate, Number(rate));
    assert.match(readData(context, 'state.customerNotice'), /सफलतापूर्वक जोड़ दिया गया/);
    assert.match(readData(context, 'renderCustomersPage()'), /DINKA-C001/);
  }

  const context = createAppContext();
  await submitCustomer(context, {
    name: 'Amit Kumar',
    mobile: '9876543210',
    area: 'Parsauni',
    startDate: '2026-11-10',
    quantity: '2',
    rate: '50.123',
    shift: 'morning',
    schedule: 'daily',
    status: 'active'
  });
  assert.equal(readData(context, 'state.customers.length'), 0);
  assert.match(readData(context, 'validateCustomerPayload({name:"Amit",mobile:"9876543210",area:"X",quantity:2,rate:"-1",startDate:"2026-11-10"})'), /दर/);
  assert.match(readData(context, 'validateCustomerPayload({name:"Amit",mobile:"12345",area:"X",quantity:2,rate:"50",startDate:"2026-11-10"})'), /मोबाइल/);
  assert.match(readData(context, 'validateCustomerPayload({name:"Amit",mobile:"9876543210",area:"X",quantity:0,rate:"50",startDate:"2026-11-10"})'), /मात्रा/);
  setData(context, { customers: [{ id: 'DINKA-C001' }] });
  assert.equal(readData(context, 'nextCustomerId()'), 'DINKA-C002');
  await submitCustomer(context, {
    name: 'Amit Kumar',
    mobile: '9876543210',
    area: 'Parsauni',
    startDate: '2026-11-10',
    quantity: '2',
    rate: '50',
    shift: 'morning',
    schedule: 'daily',
    status: 'active'
  });
  vm.runInContext('state.customers = state.customers.filter((customer) => customer.id !== "DINKA-C002")', context);
  assert.equal(readData(context, 'nextCustomerId()'), 'DINKA-C003');
});

test('updating an existing customer keeps its ID and records the before-and-after values', async () => {
  const context = createAppContext();
  const existing = {
    id: 'DINKA-C001',
    name: 'Amit Kumar',
    mobile: '9876543210',
    area: 'Parsauni',
    address: 'A block',
    startDate: '2026-11-01',
    quantity: 2,
    rate: 50,
    shift: 'morning',
    schedule: 'daily',
    status: 'active',
    notes: '',
    createdAt: '2026-11-01T10:00:00.000Z',
    changeHistory: [{ id: 'created', changedAt: '2026-11-01T10:00:00.000Z', changes: [], description: 'ग्राहक जोड़ा गया' }]
  };
  setData(context, { customers: [existing] });
  await submitCustomer(context, {
    name: existing.name,
    mobile: existing.mobile,
    area: existing.area,
    address: existing.address,
    startDate: existing.startDate,
    quantity: '1',
    rate: '50',
    shift: existing.shift,
    schedule: existing.schedule,
    status: existing.status,
    notes: existing.notes
  }, existing.id);

  const updated = readData(context, 'state.customers[0]');
  assert.equal(readData(context, 'state.customers.length'), 1);
  assert.equal(updated.id, 'DINKA-C001');
  assert.equal(updated.quantity, 1);
  assert.equal(updated.createdAt, existing.createdAt);
  assert.equal(updated.changeHistory[0].changes[0].field, 'quantity');
  assert.equal(updated.changeHistory[0].changes[0].from, 2);
  assert.equal(updated.changeHistory[0].changes[0].to, 1);
  vm.runInContext('state.selectedCustomerId = "DINKA-C001"', context);
  assert.match(readData(context, 'renderCustomerDetailsPage()'), /2 L.*→.*1 L/);
});

test('customer search and simultaneous area, shift, status, and schedule filters are applied', () => {
  const context = createAppContext();
  setData(context, {
    customers: [
      { id: 'DINKA-C001', name: 'Amit Kumar', mobile: '9876543210', area: 'Parsauni', shift: 'morning', status: 'active', schedule: 'daily' },
      { id: 'DINKA-C002', name: 'Amit Shah', mobile: '9876500000', area: 'Other', shift: 'morning', status: 'active', schedule: 'daily' },
      { id: 'DINKA-C003', name: 'Ravi', mobile: '98765 11111', area: 'Parsauni', shift: 'evening', status: 'paused', schedule: 'daily' }
    ]
  });
  vm.runInContext('state.customerFilters = { search: "amit", area: "Parsauni", shift: "morning", status: "active", schedule: "daily" }', context);
  assert.deepEqual(readData(context, 'getFilteredCustomers().map((customer) => customer.id)'), ['DINKA-C001']);
  vm.runInContext('state.customerFilters.search = "dinka-c002"', context);
  assert.deepEqual(readData(context, 'getFilteredCustomers().map((customer) => customer.id)'), []);
  vm.runInContext('state.customerFilters = { search: "9876511111", area: "Parsauni", shift: "evening", status: "paused", schedule: "daily" }', context);
  assert.deepEqual(readData(context, 'getFilteredCustomers().map((customer) => customer.id)'), ['DINKA-C003']);
});

test('customer list excludes payment details and mobile cards have responsive styles', () => {
  const context = createAppContext();
  setData(context, {
    customers: [{ id: 'DINKA-C001', name: 'Amit', mobile: '9876543210', area: 'Parsauni', quantity: 2, rate: 50, shift: 'morning', schedule: 'daily', status: 'active' }]
  });
  const html = readData(context, 'renderCustomersPage()');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.match(html, /कुल ग्राहक/);
  assert.match(html, /अस्थायी\/बंद ग्राहक/);
  assert.match(html, /Customer ID/);
  assert.doesNotMatch(html, /बकाया/);
  assert.match(html, /data-customer-filter="schedule"/);
  assert.match(styles, /@media \(max-width: 680px\)/);
  assert.match(styles, /\.customer-mobile-list\s*\{\s*display:\s*block/);
});

test('changing customer status is persisted in-place and recorded in its timeline', async () => {
  const context = createAppContext();
  const customer = {
    id: 'DINKA-C001',
    name: 'Amit',
    status: 'active',
    startDate: '2026-11-10',
    shift: 'morning',
    schedule: 'daily',
    quantity: 2,
    rate: 50,
    changeHistory: [{ id: 'created', changedAt: '2026-11-10T12:00:00.000Z', changes: [], description: 'ग्राहक जोड़ा गया' }]
  };
  setData(context, { customers: [customer], entries: [] });
  await context.updateCustomerStatus('DINKA-C001', 'paused');
  const updated = readData(context, 'state.customers[0]');
  assert.equal(readData(context, 'state.customers.length'), 1);
  assert.equal(updated.id, customer.id);
  assert.equal(updated.status, 'paused');
  assert.deepEqual(updated.changeHistory[0].changes[0], { field: 'status', from: 'active', to: 'paused' });
  assert.equal(readData(context, 'state.entries.length'), 0);
});

test('daily generation snapshots each active shift once and preserves history', () => {
  const context = createAppContext();
  setData(context, {
    customers: [
      { id: 'both', name: 'Both Shifts', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'both', quantity: 2, rate: 50 },
      { id: 'future', name: 'Future', status: 'active', startDate: '2026-11-11', schedule: 'daily', shift: 'morning', quantity: 1, rate: 40 },
      { id: 'inactive', name: 'Inactive', status: 'inactive', startDate: '2026-11-01', schedule: 'daily', shift: 'evening', quantity: 1, rate: 40 }
    ],
    entries: [
      { id: 'past', customerId: 'both', date: '2026-11-09', shift: 'morning', litres: 3, rate: 45, amount: 135, status: 'delivered' }
    ]
  });

  assert.equal(vm.runInContext('generateDailyEntries("2026-11-10")', context), true);
  assert.equal(vm.runInContext('generateDailyEntries("2026-11-10")', context), false);

  const entries = readData(context, 'state.entries');
  const todays = entries.filter((entry) => entry.date === '2026-11-10');
  assert.deepEqual(todays.map((entry) => entry.shift).sort(), ['evening', 'morning']);
  assert.ok(todays.every((entry) => entry.status === 'pending' && entry.litres === 2 && entry.rate === 50 && entry.amount === 100));
  assert.equal(entries.find((entry) => entry.id === 'past').litres, 3);
  assert.equal(entries.filter((entry) => entry.date === '2026-11-10' && entry.customerId === 'future').length, 0);
  assert.equal(entries.filter((entry) => entry.date === '2026-11-10' && entry.customerId === 'inactive').length, 0);
});

test('alternate and custom schedules honor their configured business days', () => {
  const context = createAppContext();
  setData(context, {
    customers: [
      { id: 'alternate', status: 'active', startDate: '2026-11-10', schedule: 'alternate', shift: 'morning', quantity: 1, rate: 30 },
      { id: 'custom', status: 'active', startDate: '2026-11-01', schedule: 'custom', deliveryDays: [2], shift: 'evening', quantity: 1, rate: 30 }
    ]
  });

  vm.runInContext('generateDailyEntries("2026-11-10")', context);
  assert.deepEqual(readData(context, 'state.entries').map((entry) => entry.customerId).sort(), ['alternate', 'custom']);
  vm.runInContext('state.entries = []; generateDailyEntries("2026-11-11")', context);
  assert.equal(readData(context, 'state.entries').length, 0);
});

test('date rollover generates the new local business date without deleting yesterday', async () => {
  const context = createAppContext('2026-11-10');
  setData(context, {
    customers: [{ id: 'c1', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'morning', quantity: 1, rate: 25 }],
    entries: [{ id: 'yesterday', customerId: 'c1', date: '2026-11-09', shift: 'morning', litres: 1, rate: 25, amount: 25, status: 'delivered' }]
  });
  vm.runInContext('state.observedBusinessDate = "2026-11-09"', context);

  await vm.runInContext('refreshForBusinessDate()', context);

  const entries = readData(context, 'state.entries');
  assert.equal(readData(context, 'state.observedBusinessDate'), '2026-11-10');
  assert.deepEqual(entries.map((entry) => entry.date).sort(), ['2026-11-09', '2026-11-10']);
});

test('status updates affect only the selected shift record', async () => {
  const context = createAppContext();
  setData(context, {
    entries: [
      { id: 'am', customerId: 'c1', date: '2026-11-10', shift: 'morning', status: 'pending' },
      { id: 'pm', customerId: 'c1', date: '2026-11-10', shift: 'evening', status: 'pending' }
    ]
  });

  await vm.runInContext('setDeliveryStatus("am", "delivered")', context);
  const entries = readData(context, 'state.entries');
  assert.equal(entries.find((entry) => entry.id === 'am').status, 'delivered');
  assert.equal(entries.find((entry) => entry.id === 'pm').status, 'pending');
});

test('delivery history sorts pending, not taken, missed, delivered and applies combined filters', () => {
  const context = createAppContext();
  setData(context, {
    customers: [
      { id: 'c1', name: 'Asha', mobile: '9876543210' },
      { id: 'c2', name: 'Bina', mobile: '9876500000' }
    ],
    deliveryRecords: [
      { id: 'new-delivered', customerId: 'c1', customerName: 'Asha', mobile: '9876543210', area: 'North', customerStatus: 'active', schedule: 'daily', date: '2026-11-10', shift: 'evening', status: 'delivered' },
      { id: 'new-pending', customerId: 'c1', customerName: 'Asha', mobile: '9876543210', area: 'North', customerStatus: 'active', schedule: 'daily', date: '2026-11-10', shift: 'morning', status: 'pending' },
      { id: 'other', customerId: 'c2', customerName: 'Bina', mobile: '9876500000', area: 'South', customerStatus: 'paused', schedule: 'alternate', date: '2026-11-10', shift: 'morning', status: 'not-taken' },
      { id: 'missed', customerId: 'c2', customerName: 'Bina', mobile: '9876500000', area: 'South', customerStatus: 'paused', schedule: 'alternate', date: '2026-11-10', shift: 'evening', status: 'missed' }
    ]
  });
  vm.runInContext('state.deliveryDate = "2026-11-10"', context);

  assert.deepEqual(readData(context, 'getFilteredDeliveryEntries().map((entry) => entry.id)'), [
    'new-pending', 'other', 'missed', 'new-delivered'
  ]);
  vm.runInContext('state.deliveryFilters.customer = "9876543210"; state.deliveryFilters.shift = "evening"; state.deliveryFilters.status = "delivered"; state.deliveryFilters.area = "North"; state.deliveryFilters.customerStatus = "active"; state.deliveryFilters.schedule = "daily"', context);
  assert.deepEqual(readData(context, 'getFilteredDeliveryEntries().map((entry) => entry.id)'), ['new-delivered']);
});

test('delivery customer search matches name, ID, mobile, and area', () => {
  const context = createAppContext();
  setData(context, {
    customers: [{
      id: 'DINKA-C001',
      name: 'Rambabu Sah',
      mobile: '98765 43210',
      area: 'Sipaya',
      status: 'active',
      quantity: 2,
      rate: 55,
      shift: 'morning',
      schedule: 'daily'
    }]
  });

  for (const search of ['Rambabu', 'DINKA-C001', '9876543210', 'Sipaya']) {
    assert.deepEqual(readData(context, `getDeliveryCustomerMatches(${JSON.stringify(search)}).map((customer) => customer.id)`), ['DINKA-C001']);
  }
});

test('normal delivery saves a historical snapshot without changing the milk ledger', async () => {
  const context = createAppContext('2026-11-12');
  const customer = {
    id: 'DINKA-C001',
    name: 'Rambabu Sah',
    mobile: '9876543210',
    area: 'Sipaya',
    address: 'Main Road',
    status: 'active',
    quantity: 2,
    rate: 55,
    shift: 'morning',
    schedule: 'daily',
    startDate: '2026-11-01'
  };
  setData(context, { customers: [customer], entries: [{ id: 'ledger-row', customerId: customer.id, litres: 4 }] });

  await context.submitDeliveryRecord({}, {
    customerId: customer.id,
    date: '2026-11-09',
    shift: 'morning',
    actualQuantity: '2',
    actualRate: '55',
    status: 'delivered',
    deliveryTime: '',
    note: ''
  });

  let record = readData(context, 'state.deliveryRecords[0]');
  assert.equal(record.date, '2026-11-09');
  assert.equal(record.customerId, customer.id);
  assert.equal(record.customerName, 'Rambabu Sah');
  assert.equal(record.mobile, customer.mobile);
  assert.equal(record.area, customer.area);
  assert.equal(record.address, customer.address);
  assert.equal(record.expectedQuantity, 2);
  assert.equal(record.expectedRate, 55);
  assert.equal(record.actualQuantity, 2);
  assert.equal(record.actualRate, 55);
  assert.equal(record.amount, 110);
  assert.equal(record.shift, 'morning');
  assert.equal(record.schedule, 'daily');
  assert.equal(record.customerStatus, 'active');
  assert.equal(record.status, 'delivered');
  assert.equal(record.deliveryTime, '12:00');
  assert.equal(readData(context, 'state.entries.length'), 1);
  assert.equal(readData(context, 'state.entries[0].litres'), 4);

  vm.runInContext('state.customers[0].quantity = 1; state.customers[0].rate = 60', context);
  record = readData(context, 'state.deliveryRecords[0]');
  assert.equal(record.expectedQuantity, 2);
  assert.equal(record.expectedRate, 55);
});

test('pending evening delivery is excluded from ledger and business totals', () => {
  const context = createAppContext('2026-12-10');
  setData(context, {
    customers: [{
      id: 'DINKA-C001',
      name: 'Ajit',
      mobile: '9102419648',
      area: 'Parsauni',
      status: 'active',
      startDate: '2026-12-01',
      schedule: 'daily',
      shift: 'both',
      quantity: 2,
      rate: 60
    }],
    deliveryRecords: [
      { id: 'morning', customerId: 'DINKA-C001', date: '2026-12-10', shift: 'morning', status: 'delivered', actualQuantity: 2, actualRate: 60, amount: 120 },
      { id: 'evening', customerId: 'DINKA-C001', date: '2026-12-10', shift: 'evening', status: 'pending', actualQuantity: 0, actualRate: 60, amount: 0 }
    ],
    payments: []
  });

  const totals = readData(context, 'getCustomerLedgerTotals("DINKA-C001","2026-12-10","2026-12-10")');
  assert.equal(totals.totalMilk, 2);
  assert.equal(totals.totalBill, 120);
  assert.equal(totals.outstanding, 120);
  assert.equal(totals.rows.length, 1);
  assert.equal(totals.rows[0].shift, 'morning');

  const report = readData(context, 'calculateBusinessReport({fromDate:"2026-12-10",toDate:"2026-12-10"})');
  assert.equal(report.totalMilk, 2);
  assert.equal(report.morningMilk, 2);
  assert.equal(report.eveningMilk, 0);
  assert.equal(report.totalSales, 120);
  assert.equal(report.outstandingAmount, 120);
  assert.equal(report.outstandingCustomers, 1);
  assert.equal(report.collectionPercent, 0);
});

test('delivery date and shift uniqueness update the existing record instead of duplicating', async () => {
  const context = createAppContext();
  setData(context, {
    customers: [{ id: 'c1', name: 'Asha', quantity: 2, rate: 50, shift: 'both', status: 'active' }]
  });
  const base = { customerId: 'c1', date: '2026-11-09', shift: 'morning', actualRate: '50', status: 'pending' };
  await context.submitDeliveryRecord({}, { ...base, actualQuantity: '2' });
  const originalId = readData(context, 'state.deliveryRecords[0].id');
  await context.submitDeliveryRecord({}, { ...base, actualQuantity: '1', status: 'delivered' });

  assert.equal(readData(context, 'state.deliveryRecords.length'), 1);
  assert.equal(readData(context, 'state.deliveryRecords[0].id'), originalId);
  assert.equal(readData(context, 'state.deliveryRecords[0].date'), '2026-11-09');
  assert.equal(readData(context, 'state.deliveryRecords[0].actualQuantity'), 1);
  assert.equal(readData(context, 'state.deliveryRecords[0].amount'), 50);

  await context.submitDeliveryRecord({}, { ...base, shift: 'evening', actualQuantity: '2' });
  assert.equal(readData(context, 'state.deliveryRecords.length'), 2);
});

test('opening a saved date reloads its snapshot and changing status to pending requires an explicit edit', async () => {
  const context = createAppContext();
  setData(context, {
    customers: [{ id: 'c1', name: 'Asha', quantity: 2, rate: 50, shift: 'morning', status: 'active' }]
  });
  await context.submitDeliveryRecord({}, {
    customerId: 'c1',
    date: '2026-11-09',
    shift: 'morning',
    actualQuantity: '1',
    actualRate: '60',
    status: 'delivered'
  });
  vm.runInContext('state.customers[0].quantity = 3; state.customers[0].rate = 70; state.selectedDeliveryCustomerId = "c1"; state.deliveryDate = "2026-11-09"; state.deliveryShift = "morning"', context);
  let html = readData(context, 'renderDeliveryPage()');
  assert.match(html, /निर्धारित मात्रा[\s\S]*?2 L/);
  assert.match(html, /name="actualQuantity" value="1"/);
  assert.match(html, /name="actualRate" value="60"/);

  context.confirm = () => false;
  await context.submitDeliveryRecord({}, {
    customerId: 'c1',
    date: '2026-11-09',
    shift: 'morning',
    actualQuantity: '1',
    actualRate: '60',
    status: 'pending',
    deliveryTime: '12:00'
  });
  assert.equal(readData(context, 'state.deliveryRecords[0].status'), 'delivered');

  context.confirm = () => true;
  await context.submitDeliveryRecord({}, {
    customerId: 'c1',
    date: '2026-11-09',
    shift: 'morning',
    actualQuantity: '1',
    actualRate: '60',
    status: 'pending',
    deliveryTime: '12:00'
  });
  assert.equal(readData(context, 'state.deliveryRecords[0].status'), 'pending');
});

test('delivery quantity comparison and all delivery statuses use operator-friendly labels', () => {
  const context = createAppContext();
  assert.equal(readData(context, 'getDeliveryDifferenceText(2, 1)'), '1 L कम');
  assert.equal(readData(context, 'getDeliveryDifferenceText(2, 3)'), '1 L अधिक');
  assert.equal(readData(context, 'getDeliveryDifferenceText(2, 2)'), 'सही मात्रा');
  assert.match(readData(context, 'deliveryStatusLabel("pending")'), /बाकी है/);
  assert.match(readData(context, 'deliveryStatusLabel("delivered")'), /डिलीवरी हो गई/);
  assert.match(readData(context, 'deliveryStatusLabel("not-taken")'), /नहीं लिया/);
  assert.match(readData(context, 'deliveryStatusLabel("missed")'), /डिलीवरी छूटी/);
});

test('delivery validation accepts zero and up to two rate decimals and rejects invalid values', async () => {
  for (const rate of ['50', '50.5', '50.25', '51.75']) {
    const context = createAppContext();
    setData(context, { customers: [{ id: 'c1', name: 'Asha', quantity: 2, rate: 55, status: 'active' }] });
    await context.submitDeliveryRecord({}, {
      customerId: 'c1',
      date: '2026-11-09',
      shift: 'morning',
      actualQuantity: '0',
      actualRate: rate,
      status: 'not-taken'
    });
    assert.equal(readData(context, 'state.deliveryRecords.length'), 1);
    assert.equal(readData(context, 'state.deliveryRecords[0].actualRate'), Number(rate));
    assert.equal(readData(context, 'state.deliveryRecords[0].amount'), 0);
    assert.equal(readData(context, 'state.deliveryRecords[0].status'), 'not-taken');
  }

  const invalid = createAppContext();
  setData(invalid, { customers: [{ id: 'c1', name: 'Asha', quantity: 2, rate: 55, status: 'active' }] });
  await invalid.submitDeliveryRecord({}, {
    customerId: 'c1',
    date: '2026-11-09',
    shift: 'morning',
    actualQuantity: '1.234',
    actualRate: '50.123',
    status: 'pending'
  });
  assert.equal(readData(invalid, 'state.deliveryRecords.length'), 0);
  await invalid.submitDeliveryRecord({}, {
    customerId: 'missing',
    date: '2026-11-09',
    shift: 'morning',
    actualQuantity: '1',
    actualRate: '50',
    status: 'pending'
  });
  assert.equal(readData(invalid, 'state.deliveryRecords.length'), 0);
});

test('delivery defaults keep a configured zero rate instead of substituting the company rate', () => {
  const context = createAppContext();
  setData(context, {
    customers: [{ id: 'zero-rate', name: 'Asha', quantity: 1, rate: 0, status: 'active' }]
  });
  assert.equal(readData(context, 'snapshotDeliveryCustomer(state.customers[0]).expectedRate'), 0);
});

test('delivery screen shows date-based summary, customer snapshot, and mobile cards without ledger integration', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    customers: [{
      id: 'DINKA-C001',
      name: 'Rambabu Sah',
      mobile: '9876543210',
      area: 'Sipaya',
      address: 'Main Road',
      status: 'active',
      quantity: 2,
      rate: 55,
      shift: 'morning',
      schedule: 'daily',
      startDate: '2026-11-01'
    }]
  });
  vm.runInContext('state.selectedDeliveryCustomerId = "DINKA-C001"; state.deliverySearch = "Rambabu Sah"; state.deliveryDate = "2026-11-09"', context);
  const html = readData(context, 'renderDeliveryPage()');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

  assert.match(html, /दूध डिलीवरी/);
  assert.match(html, /ग्राहकों की दूध डिलीवरी दर्ज करें और दिनवार रिकॉर्ड देखें।/);
  assert.match(html, /DINKA-C001/);
  assert.match(html, /Rambabu Sah/);
  assert.match(html, /data-delivery-date type="date" value="2026-11-09"/);
  assert.match(html, /name="actualQuantity" value="2"/);
  assert.match(html, /name="actualRate" value="55"/);
  assert.match(html, /✓ डिलीवरी पूरी करें/);
  assert.match(styles, /\.delivery-mobile-list\s*\{\s*display:\s*none/);
  assert.match(styles, /@media \(max-width: 680px\)[\s\S]*\.delivery-mobile-list\s*\{\s*display:\s*grid/);
  assert.equal(readData(context, 'state.entries.length'), 0);
  assert.doesNotMatch(readData(context, 'NAV_ITEMS.map((item) => item.label).join(" ")'), /आज का दूध/);
});

test('business report applies customer, area, shift, and date filters to existing records', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    customers: [
      { id: 'c1', name: 'Asha Devi', mobile: '9876543210', area: 'Parsauni', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'morning', quantity: 2, rate: 50 },
      { id: 'c2', name: 'Rita Devi', mobile: '9876543211', area: 'Sipaya', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'evening', quantity: 1, rate: 60 }
    ],
    deliveryRecords: [
      { id: 'd1', customerId: 'c1', customerName: 'Asha Devi', area: 'Parsauni', date: '2026-11-01', shift: 'morning', status: 'delivered', actualQuantity: 2, actualRate: 50, amount: 100 },
      { id: 'd2', customerId: 'c1', customerName: 'Asha Devi', area: 'Parsauni', date: '2026-11-02', shift: 'morning', status: 'not-taken', actualQuantity: 0, amount: 0 },
      { id: 'd3', customerId: 'c1', customerName: 'Asha Devi', area: 'Parsauni', date: '2026-11-03', shift: 'morning', status: 'missed', actualQuantity: 0, amount: 0 },
      { id: 'd4', customerId: 'c2', customerName: 'Rita Devi', area: 'Sipaya', date: '2026-11-01', shift: 'evening', status: 'delivered', actualQuantity: 1, actualRate: 60, amount: 60 }
    ],
    entries: [
      { id: 'legacy-duplicate', customerId: 'c1', date: '2026-11-01', shift: 'morning', status: 'delivered', litres: 2, amount: 100 },
      { id: 'ledger-pending', customerId: 'c1', date: '2026-11-04', shift: 'morning', status: 'pending', litres: 0, amount: 20 }
    ],
    payments: [
      { id: 'p1', customerId: 'c1', date: '2026-11-01', type: 'payment', amount: 40 },
      { id: 'p2', customerId: 'c1', date: '2026-11-02', type: 'advance', amount: 25 },
      { id: 'p3', customerId: 'c2', date: '2026-11-01', type: 'payment', amount: 60 }
    ],
    expenses: [
      { id: 'e1', date: '2026-11-01', category: 'Fuel', amount: 10 },
      { id: 'e2', date: '2026-11-10', category: 'Transport', amount: 20 }
    ]
  });

  const report = readData(context, 'calculateBusinessReport({customer:"9876543210",area:"Parsauni",shift:"morning",fromDate:"2026-11-01",toDate:"2026-11-03"})');
  assert.equal(report.totalMilk, 2);
  assert.equal(report.totalSales, 100);
  assert.equal(report.totalReceived, 40);
  assert.equal(report.totalAdvance, 25);
  assert.equal(report.currentOutstanding, 35);
  assert.equal(report.totalPotentialService, 3);
  assert.equal(report.actualServiceCount, 1);
  assert.equal(report.customerSkipCount, 1);
  assert.equal(report.serviceNotGivenCount, 1);
  assert.equal(report.totalExpenses, 10);
  assert.equal(report.netResult, 90);
  assert.equal(report.dailyRows.length, 3);
  assert.equal(report.dailyRows[0].date, '2026-11-01');
  assert.equal(report.dailyRows[0].received, 40);
  assert.equal(report.dailyRows[0].netResult, 90);
  assert.equal(report.shiftSummaries[0].sales, 100);
  assert.equal(report.shiftSummaries[1].sales, 0);
});

test('business report applies customer status and calculates growth and expense health', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    customers: [
      { id: 'c1', name: 'Asha', area: 'Parsauni', status: 'active', startDate: '2026-11-05', shift: 'morning', quantity: 2, rate: 50 },
      { id: 'c2', name: 'Rita', area: 'Sipaya', status: 'paused', startDate: '2026-10-20', shift: 'evening', quantity: 1, rate: 60 }
    ],
    deliveryRecords: [
      { id: 'd1', customerId: 'c1', date: '2026-11-10', shift: 'morning', status: 'delivered', actualQuantity: 2, actualRate: 50, amount: 100 }
    ],
    payments: [
      { id: 'p1', customerId: 'c1', date: '2026-11-10', type: 'payment', amount: 40 }
    ],
    expenses: [
      { id: 'e1', date: '2026-11-10', category: 'Fuel', amount: 25, paidAmount: 10 },
      { id: 'e2', date: '2026-10-10', category: 'Fuel', amount: 20, paidAmount: 20 }
    ]
  });

  const report = readData(context, 'calculateBusinessReport({status:"active",fromDate:"2026-11-01",toDate:"2026-11-12"})');
  assert.equal(report.totalCustomers, 1);
  assert.equal(report.activeCustomers, 1);
  assert.equal(report.pausedCustomers, 0);
  assert.equal(report.newCustomers, 1);
  assert.equal(report.totalSales, 100);
  assert.equal(report.totalReceived, 40);
  assert.equal(report.totalExpenses, 25);
  assert.equal(report.paidExpenses, 10);
  assert.equal(report.remainingExpenses, 15);
  assert.equal(report.expenseRatio, 25);
  assert.equal(report.collectionPercent, 40);
  assert.equal(report.previousSales, 0);
});

test('business report excludes reversed payments and cancelled expenses', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    customers: [
      { id: 'c1', name: 'Asha', area: 'Parsauni', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'morning', quantity: 2, rate: 50 }
    ],
    deliveryRecords: [
      { id: 'd1', customerId: 'c1', customerName: 'Asha', area: 'Parsauni', date: '2026-11-10', shift: 'morning', status: 'delivered', actualQuantity: 2, amount: 100 }
    ],
    payments: [
      { id: 'p1', customerId: 'c1', date: '2026-11-10', type: 'payment', amount: 40 },
      { id: 'p2', customerId: 'c1', date: '2026-11-10', type: 'payment', amount: 30, reversed: true }
    ],
    expenses: [
      { id: 'e1', date: '2026-11-10', category: 'Fuel', amount: 25 },
      { id: 'e2', date: '2026-11-10', category: 'Fuel', amount: 100, cancelled: true }
    ]
  });

  const report = readData(context, 'calculateBusinessReport({fromDate:"2026-11-10",toDate:"2026-11-10"})');
  assert.equal(report.totalReceived, 40);
  assert.equal(report.totalExpenses, 25);
  assert.equal(report.netResult, 75);
});

test('business report renders as a read-only dynamic report and rejects invalid date ranges', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    customers: [{ id: 'c1', name: 'Asha', area: 'Parsauni', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'both', quantity: 1, rate: 50 }],
    deliveryRecords: [{ id: 'd1', customerId: 'c1', customerName: 'Asha', area: 'Parsauni', date: '2026-11-10', shift: 'morning', status: 'delivered', actualQuantity: 1, amount: 50 }]
  });
  const html = readData(context, 'renderBusinessReportPage()');
  assert.match(html, /बिज़नेस रिपोर्ट/);
  assert.match(html, /कुल दूध/);
  assert.match(html, /प्राप्त भुगतान/);
  assert.match(html, /क्षेत्र के अनुसार/);
  assert.match(html, /Net Result = बिक्री − खर्च/);
  assert.doesNotMatch(html, /data-form="(?:payment|expense)"/);
  assert.doesNotMatch(html, /data-action="delete-expense"/);

  const invalid = readData(context, 'calculateBusinessReport({fromDate:"2026-11-12",toDate:"2026-11-01"})');
  assert.match(invalid.error, /सही अवधि/);
  vm.runInContext('state.businessReportFilters.fromDate = "2026-11-12"; state.businessReportFilters.toDate = "2026-11-01"', context);
  assert.match(readData(context, 'renderBusinessReportPage()'), /कृपया From Date और To Date की सही अवधि चुनें/);
});

test('empty business report stays empty instead of loading hard-coded sample records', () => {
  const context = createAppContext('2026-11-12');
  const report = readData(context, 'calculateBusinessReport({fromDate:"2026-11-01",toDate:"2026-11-12"})');
  assert.equal(report.totalMilk, 0);
  assert.equal(report.totalSales, 0);
  assert.equal(report.totalReceived, 0);
  assert.equal(report.totalAdvance, 0);
  assert.equal(report.totalExpenses, 0);
  assert.equal(report.customerSummaries.length, 0);
  assert.equal(readData(context, 'typeof seedSampleData'), 'undefined');
});

test('business report period buttons work without changing other section filters', async () => {
  const context = createAppContext('2026-11-12');
  vm.runInContext('state.deliveryDate = "2026-11-10"; state.ledgerFilters.period = "week"; state.expenseFilters.period = "year"', context);
  const todayButton = {
    dataset: { period: 'today' },
    value: 'today',
    matches(selector) { return selector === '[data-business-report-filter="period"]'; }
  };

  await context.documentListeners.click({ target: todayButton });

  assert.equal(readData(context, 'state.businessReportFilters.period'), 'today');
  assert.equal(readData(context, 'getBusinessReportDateRange(state.businessReportFilters).fromDate'), '2026-11-12');
  assert.equal(readData(context, 'state.deliveryDate'), '2026-11-10');
  assert.equal(readData(context, 'state.ledgerFilters.period'), 'week');
  assert.equal(readData(context, 'state.expenseFilters.period'), 'year');
});

test('business report custom date range applies from report controls only', async () => {
  const context = createAppContext('2026-11-12');
  vm.runInContext('state.businessReportFilters = { period: "custom", fromDate: "", toDate: "" }; state.deliveryDate = "2026-11-09"; state.ledgerFilters.period = "week"; state.expenseFilters.period = "year"', context);
  const fromDate = {
    dataset: { businessReportFilter: 'fromDate' },
    value: '2026-11-01',
    matches(selector) { return selector === '[data-business-report-filter="fromDate"], [data-business-report-filter="toDate"]'; }
  };
  const toDate = {
    dataset: { businessReportFilter: 'toDate' },
    value: '2026-11-10',
    matches(selector) { return selector === '[data-business-report-filter="fromDate"], [data-business-report-filter="toDate"]'; }
  };
  context.documentListeners.input({ target: fromDate });
  context.documentListeners.input({ target: toDate });

  const applyButton = {
    matches() { return false; },
    closest(selector) {
      return selector === '[data-action]' ? { dataset: { action: 'apply-business-report-custom-range' } } : null;
    }
  };
  await context.documentListeners.click({ target: applyButton });

  assert.deepEqual(readData(context, 'state.businessReportFilters'), {
    period: 'custom',
    fromDate: '2026-11-01',
    toDate: '2026-11-10'
  });
  assert.equal(readData(context, 'getBusinessReportDateRange(state.businessReportFilters).fromDate'), '2026-11-01');
  assert.equal(readData(context, 'state.deliveryDate'), '2026-11-09');
  assert.equal(readData(context, 'state.ledgerFilters.period'), 'week');
  assert.equal(readData(context, 'state.expenseFilters.period'), 'year');
});

test('business expense summary uses selected period and excludes cancelled expenses', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    expenses: [
      { id: 'e1', date: '2026-11-10', category: 'दूध खरीद', amount: 5000, paidAmount: 3000, paymentMethod: 'UPI' },
      { id: 'e2', date: '2026-11-11', category: 'पेट्रोल / Fuel', amount: 1000, paidAmount: 1000, paymentMethod: 'Cash' },
      { id: 'e3', date: '2026-11-11', category: 'Repair', amount: 2000, paidAmount: 0, paymentMethod: 'Credit', cancelled: true }
    ]
  });
  const summary = readData(context, 'calculateExpenseSummary({period:"custom",fromDate:"2026-11-01",toDate:"2026-11-12",search:"",category:"",paymentMethod:"",paymentStatus:"",amountRange:""})');
  assert.equal(summary.totalExpense, 6000);
  assert.equal(summary.totalPaid, 4000);
  assert.equal(summary.remaining, 2000);
  assert.equal(summary.highestCategory.category, 'दूध खरीद');
  assert.equal(summary.categoryRows.length, 2);
  assert.equal(summary.rows.length, 2);
});

test('expense page renders independent form, filters, and no customer fields', () => {
  const context = createAppContext('2026-11-12');
  setData(context, { expenses: [] });
  vm.runInContext('state.expenseFormOpen = true', context);
  const html = readData(context, 'renderExpensesPage()');
  assert.match(html, /बिज़नेस खर्च/);
  assert.match(html, /data-form="expense"/);
  assert.match(html, /Payment Status/);
  assert.match(html, /Custom Range/);
  assert.doesNotMatch(html, /Customer DINKA ID|ग्राहक डिलीवरी|customerId/);
});

test('business report uses expense-style period and custom date filters', () => {
  const context = createAppContext('2026-11-12');
  setData(context, {
    customers: [
      { id: 'c1', name: 'Asha', area: 'Parsauni', status: 'active', startDate: '2026-11-01', schedule: 'daily', shift: 'morning', quantity: 2, rate: 50 }
    ],
    entries: [
      { id: 'e-old', customerId: 'c1', date: '2026-11-01', shift: 'morning', litres: 2, amount: 100, status: 'delivered' },
      { id: 'e-new', customerId: 'c1', date: '2026-11-10', shift: 'morning', litres: 1, amount: 50, status: 'delivered' }
    ],
    payments: [
      { id: 'p1', customerId: 'c1', date: '2026-11-10', type: 'payment', amount: 30 }
    ],
    expenses: [
      { id: 'x1', date: '2026-11-10', category: 'Fuel', amount: 20, paidAmount: 10 }
    ]
  });

  vm.runInContext('state.businessReportFilters = {period:"custom",fromDate:"2026-11-10",toDate:"2026-11-10"}', context);
  const report = readData(context, 'calculateBusinessReport(state.businessReportFilters)');
  assert.equal(report.totalSales, 50);
  assert.equal(report.totalReceived, 30);
  assert.equal(report.totalMilk, 1);
  assert.equal(report.totalExpenses, 20);
  assert.equal(report.netResult, 30);

  const html = readData(context, 'renderBusinessReportPage()');
  assert.match(html, /expense-range-panel/);
  assert.match(html, /expense-period-options/);
  assert.match(html, /expense-custom-range/);
  assert.match(html, /data-action="apply-business-report-custom-range"/);
  assert.match(html, /दैनिक बिक्री प्रवृत्ति/);
  assert.match(html, /Expense Category/);
  assert.match(html, /₹50/);
  assert.match(html, /₹20/);
});
