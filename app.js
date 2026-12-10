const NAV_ITEMS = [
  { group: 'ग्राहक / सेवा प्रबंधन', key: 'delivery', label: 'दूध डिलीवरी' },
  { group: 'ग्राहक / सेवा प्रबंधन', key: 'customers', label: 'ग्राहक प्रबंधन' },
  { group: 'ग्राहक / सेवा प्रबंधन', key: 'ledger', label: 'ग्राहक हिसाब-किताब' },
  { group: 'बिज़नेस प्रबंधन', key: 'expenses', label: 'बिज़नेस खर्च' },
  { group: 'बिज़नेस प्रबंधन', key: 'business-report', label: 'बिज़नेस रिपोर्ट' }
];

const state = {
  page: 'delivery',
  db: null,
  settings: {
    id: 'company-settings',
    companyName: 'DINKA Milk & Dairy',
    defaultRate: 60,
    currency: '₹',
    city: 'दिल्ली',
    phone: '+91 98765 43210'
  },
  customers: [],
  entries: [],
  deliveryRecords: [],
  payments: [],
  expenses: [],
  expenseCategories: [
    'दूध खरीद', 'चारा / पशु संबंधित', 'पेट्रोल / Fuel', 'Delivery खर्च',
    'बिजली', 'पानी', 'किराया', 'Salary / मजदूरी', 'Packaging', 'Repair',
    'Maintenance', 'Mobile / Internet', 'Marketing', 'Equipment', 'Other'
  ],
  expenseFilters: {
    period: 'month',
    fromDate: '',
    toDate: '',
    search: '',
    category: '',
    paymentMethod: '',
    paymentStatus: '',
    amountRange: ''
  },
  editingExpenseId: '',
  expenseFormOpen: false,
  expenseDetailId: '',
  pendingExpenseReceipt: null,
  activities: [],
  businessReportFilters: {
    period: 'month',
    fromDate: '',
    toDate: ''
  },
  selectedBillingCustomer: '',
  selectedCustomerId: '',
  editingCustomerId: '',
  customerNotice: '',
  customerFilters: {
    search: '',
    area: '',
    shift: '',
    status: '',
    schedule: ''
  },
  deliveryFilters: {
    customer: '',
    date: '',
    shift: '',
    status: '',
    area: '',
    customerStatus: '',
    schedule: ''
  },
  deliveryDate: '',
  deliverySearch: '',
  deliverySearchOpen: false,
  selectedDeliveryCustomerId: '',
  deliveryShift: '',
  editingPaymentId: '',
  ledgerFilters: {
    search: '',
    area: '',
    shift: '',
    status: '',
    paymentStatus: '',
    period: 'month',
    fromDate: '',
    toDate: '',
    sort: 'outstanding-desc'
  },
  observedBusinessDate: ''
};

const legacyDbName = 'dinka-milk-dairy-db';
let dbName = '';
let appInitialized = false;

document.addEventListener('DOMContentLoaded', () => {
  if (window.dinkaUser) init();
});
window.addEventListener('dinka:authenticated', init);

document.addEventListener('click', async (event) => {
  if (event.target && typeof event.target.matches === 'function' && event.target.matches('[data-expense-filter="period"]')) {
    state.expenseFilters.period = event.target.value;
    state.expenseFilters.fromDate = '';
    state.expenseFilters.toDate = '';
    render();
    return;
  }
  const reportPeriodTarget = event.target && typeof event.target.matches === 'function'
    && event.target.matches('[data-business-report-filter="period"]')
    ? event.target
    : null;
  if (reportPeriodTarget) {
    state.businessReportFilters.period = reportPeriodTarget.dataset.period || reportPeriodTarget.value;
    state.businessReportFilters.fromDate = '';
    state.businessReportFilters.toDate = '';
    render();
    return;
  }
  const actionTarget = event.target.closest('[data-action]');
  if (!actionTarget) return;

  const action = actionTarget.dataset.action;

  if (action === 'apply-business-report-custom-range') {
    if (!state.businessReportFilters.fromDate || !state.businessReportFilters.toDate) {
      showToast('From Date और To Date दोनों चुनें।');
      return;
    }
    if (state.businessReportFilters.fromDate > state.businessReportFilters.toDate) {
      showToast('To Date, From Date के बाद होनी चाहिए।');
      return;
    }
    render();
    return;
  }

  if (action === 'navigate') {
    state.page = actionTarget.dataset.page;
    if (state.page !== 'customers') state.customerNotice = '';
    render();
    return;
  }

  if (action === 'select-delivery-customer') {
    const customer = getCustomerById(actionTarget.dataset.id);
    if (!customer) {
      showToast('ग्राहक नहीं मिला।');
      return;
    }
    state.selectedDeliveryCustomerId = customer.id;
    state.deliverySearch = customer.name;
    state.deliverySearchOpen = false;
    const savedDelivery = state.deliveryRecords.find((record) =>
      record.customerId === customer.id && record.date === (state.deliveryDate || todayISO())
    );
    state.deliveryShift = (savedDelivery && savedDelivery.shift) || deliveryShiftsForCustomer(customer)[0] || 'morning';
    render();
    return;
  }

  if (action === 'clear-delivery-customer') {
    state.selectedDeliveryCustomerId = '';
    state.deliverySearch = '';
    state.deliverySearchOpen = false;
    state.deliveryShift = '';
    render();
    return;
  }

  if (action === 'select-delivery-record') {
    const record = getDeliveryRecordById(actionTarget.dataset.id);
    const customerId = actionTarget.dataset.customerId || (record && record.customerId);
    const date = actionTarget.dataset.date || (record && record.date);
    const shift = actionTarget.dataset.shift || (record && record.shift);
    if (!customerId || !date || !shift) {
      showToast('डिलीवरी रिकॉर्ड नहीं मिला।');
      return;
    }
    state.selectedDeliveryCustomerId = customerId;
    state.deliveryDate = date;
    state.deliverySearch = (record && record.customerName) || getCustomerName(customerId);
    state.deliverySearchOpen = false;
    state.deliveryShift = shift;
    render();
    return;
  }

  if (action === 'export-data') {
    await exportData();
    return;
  }

  if (action === 'view-customer') {
    state.selectedCustomerId = actionTarget.dataset.id;
    state.page = 'customer-details';
    render();
    return;
  }

  if (action === 'edit-customer') {
    state.editingCustomerId = actionTarget.dataset.id;
    state.page = 'customer-manage';
    render();
    return;
  }

  if (action === 'select-customer-for-edit') {
    state.editingCustomerId = actionTarget.dataset.id;
    render();
    return;
  }

  if (action === 'clear-customer-filters') {
    state.customerFilters = { search: '', area: '', shift: '', status: '', schedule: '' };
    render();
    return;
  }

  if (action === 'refresh-business-report') {
    render();
    showToast('Business Report अपडेट हो गया।');
    return;
  }

  if (action === 'clear-business-report-filters') {
    state.businessReportFilters = { period: 'month', fromDate: '', toDate: '' };
    render();
    return;
  }

  if (action === 'delete-customer') {
    const id = actionTarget.dataset.id;
    if (!confirm('क्या इस ग्राहक और उसका पूरा लेज़र (दूध व भुगतान रिकॉर्ड सहित) स्थायी रूप से हटाना चाहते हैं?')) return;
    state.customers = state.customers.filter((customer) => customer.id !== id);
    state.entries = state.entries.filter((entry) => entry.customerId !== id);
    state.payments = state.payments.filter((payment) => payment.customerId !== id);
    pushActivity('ग्राहक हटाया गया', `ग्राहक ID: ${id}; संबंधित लेज़र रिकॉर्ड भी हटाए गए`);
    if (state.selectedCustomerId === id) state.selectedCustomerId = '';
    if (state.editingCustomerId === id) state.editingCustomerId = '';
    await persistData();
    render();
    return;
  }

  if (action === 'delete-entry') {
    const id = actionTarget.dataset.id;
    if (!confirm('क्या आप यह दूध रिकॉर्ड हटाना चाहते हैं?')) return;
    state.entries = state.entries.filter((entry) => entry.id !== id);
    pushActivity('दूध रिकॉर्ड हटाया गया', `रिकॉर्ड ID: ${id}`);
    await persistData();
    render();
    return;
  }

  if (action === 'toggle-delivery-status') {
    const entry = state.entries.find((item) => item.id === actionTarget.dataset.id);
    if (!entry) {
      showToast('डिलीवरी रिकॉर्ड नहीं मिला।');
      return;
    }
    await setDeliveryStatus(entry.id, entry.status === 'pending' ? 'delivered' : 'pending');
    return;
  }

  if (action === 'delete-payment') {
    const id = actionTarget.dataset.id;
    if (!confirm('क्या आप यह भुगतान हटाना चाहते हैं?')) return;
    state.payments = state.payments.filter((payment) => payment.id !== id);
    pushActivity('भुगतान रिकॉर्ड हटाया गया', `भुगतान ID: ${id}`);
    await persistData();
    render();
    return;
  }

  if (action === 'reverse-payment') {
    const id = actionTarget.dataset.id;
    if (!confirm('क्या इस भुगतान को उलटकर हिसाब में कैंसल करना है?')) return;
    const payment = state.payments.find((item) => item.id === id);
    if (payment) payment.reversed = true;
    pushActivity('भुगतान रिवर्स हुआ', `भुगतान ID: ${id}`);
    await persistData();
    render();
    return;
  }

  if (action === 'edit-payment') {
    state.editingPaymentId = actionTarget.dataset.id;
    render();
    return;
  }

  if (action === 'cancel-payment-edit') {
    state.editingPaymentId = '';
    render();
    return;
  }

  if (action === 'select-ledger-customer') {
    state.selectedCustomerId = actionTarget.dataset.id;
    state.editingPaymentId = '';
    render();
    return;
  }

  if (action === 'clear-ledger-filters') {
    state.ledgerFilters = {
      search: '', area: '', shift: '', status: '', paymentStatus: '',
      period: 'month', fromDate: '', toDate: '', sort: 'outstanding-desc'
    };
    render();
    return;
  }

  if (action === 'open-expense-form') {
    state.expenseFormOpen = true;
    state.editingExpenseId = actionTarget.dataset.id || '';
    state.expenseDetailId = '';
    render();
    return;
  }

  if (action === 'close-expense-form') {
    state.expenseFormOpen = false;
    state.editingExpenseId = '';
    state.pendingExpenseReceipt = null;
    render();
    return;
  }

  if (action === 'view-expense') {
    state.expenseDetailId = actionTarget.dataset.id;
    state.expenseFormOpen = false;
    state.editingExpenseId = '';
    render();
    return;
  }

  if (action === 'close-expense-detail') {
    state.expenseDetailId = '';
    render();
    return;
  }

  if (action === 'edit-expense') {
    state.editingExpenseId = actionTarget.dataset.id;
    state.expenseDetailId = '';
    state.expenseFormOpen = true;
    state.pendingExpenseReceipt = null;
    render();
    return;
  }

  if (action === 'cancel-expense') {
    const id = actionTarget.dataset.id;
    const expense = state.expenses.find((item) => item.id === id);
    if (!expense || !confirm('क्या आप इस खर्च को कैंसल करना चाहते हैं?')) return;
    expense.cancelled = true;
    expense.cancelledAt = new Date().toISOString();
    pushActivity('खर्च कैंसल हुआ', `${expense.category} — ${formatMoney(expense.amount)}`);
    await persistData();
    render();
    return;
  }

});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;

  const formType = form.dataset.form;
  if (!formType) return;

  event.preventDefault();

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());
  if (formType === 'customer') {
    payload.deliveryDays = formData.getAll('deliveryDays').map(Number);
  }

  if (formType === 'delivery-record') {
    await submitDeliveryRecord(form, payload);
    return;
  }

  if (formType === 'customer') {
    const customerId = form.dataset.customerId || nextCustomerId();
    const existingCustomer = state.customers.find((customer) => customer.id === customerId);
    const customerPayload = {
      id: customerId,
      name: String(payload.name || '').trim(),
      mobile: String(payload.mobile || '').trim(),
      address: String(payload.address || '').trim(),
      area: String(payload.area || '').trim(),
      status: normalizeCustomerStatus(payload.status || 'active'),
      quantity: Number(payload.quantity),
      rate: String(payload.rate || '').trim(),
      schedule: payload.schedule || 'daily',
      deliveryDays: payload.schedule === 'custom' ? payload.deliveryDays : [],
      shift: payload.shift || 'morning',
      startDate: payload.startDate || todayISO(),
      notes: String(payload.notes || '').trim(),
      createdAt: existingCustomer ? existingCustomer.createdAt : new Date().toISOString()
    };

    const validationError = validateCustomerPayload(customerPayload);
    if (validationError) {
      showToast(validationError);
      return;
    }

    const existingIndex = state.customers.findIndex((customer) => customer.id === customerId);
    const previousCustomer = existingIndex >= 0 ? state.customers[existingIndex] : null;
    const previousSettings = state.settings;
    const previousEntries = [...state.entries];
    const previousActivities = [...state.activities];
    const now = new Date().toISOString();
    customerPayload.rate = Number(customerPayload.rate);
    customerPayload.updatedAt = now;
    if (previousCustomer) {
      const changes = getCustomerChanges(previousCustomer, customerPayload);
      customerPayload.changeHistory = [...(previousCustomer.changeHistory || [])];
      if (changes.length) {
        customerPayload.changeHistory.unshift({ id: createId('change'), changedAt: now, changes });
      }
      state.customers[existingIndex] = { ...previousCustomer, ...customerPayload };
    } else {
      customerPayload.changeHistory = [{
        id: createId('change'),
        changedAt: now,
        changes: [],
        description: 'ग्राहक जोड़ा गया'
      }];
      state.customers.unshift(customerPayload);
      const sequence = /^DINKA-C(\d+)$/.exec(customerId);
      if (sequence) {
        const savedSequence = Number(state.settings.customerSequence || 0);
        state.settings = {
          ...state.settings,
          customerSequence: Math.max(Number.isSafeInteger(savedSequence) && savedSequence >= 0 ? savedSequence : 0, Number(sequence[1]))
        };
      }
    }

    pushActivity(previousCustomer ? 'ग्राहक अपडेट हुआ' : 'नया ग्राहक जोड़ा गया', customerPayload.name);
    const submitButton = form.querySelector('[type="submit"]');
    const originalButtonText = submitButton ? submitButton.textContent : '';
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'सेव हो रहा है...';
    }

    try {
      if (customerPayload.status === 'active') generateDailyEntries();
      await persistCustomerData();
    } catch (error) {
      if (previousCustomer) state.customers[existingIndex] = previousCustomer;
      else state.customers = state.customers.filter((customer) => customer.id !== customerId);
      state.settings = previousSettings;
      state.entries = previousEntries;
      state.activities = previousActivities;
      console.error('ग्राहक सेव नहीं हो सका:', error);
      showToast('ग्राहक सेव नहीं हो सका। कृपया दोबारा प्रयास करें।');
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = originalButtonText;
      }
      return;
    }

    if (previousCustomer) {
      state.editingCustomerId = customerId;
      render();
      showToast('ग्राहक की जानकारी सफलतापूर्वक अपडेट हुई।');
    } else {
      state.customerNotice = 'आपका नया ग्राहक सफलतापूर्वक जोड़ दिया गया है।';
      state.page = 'customers';
      render();
      showToast('आपका नया ग्राहक सफलतापूर्वक जोड़ दिया गया है।');
    }
    return;
  }

  if (formType === 'milk-entry') {
    const customerId = payload.customerId;
    if (!customerId) {
      showToast('कृपया ग्राहक चुनें।');
      return;
    }

    const date = todayISO();
    const litres = Number(payload.litres || 0);
    const rate = Number(payload.rate || getCustomerRate(customerId));
    const amount = Number((litres * rate).toFixed(2));
    const shift = payload.shift || 'morning';

    if (!['morning', 'evening'].includes(shift)) {
      showToast('कृपया सुबह या शाम की अलग डिलीवरी चुनें।');
      return;
    }

    const existingEntry = state.entries.find((item) =>
      item.customerId === customerId && item.date === date && item.shift === shift
    );
    const entry = {
      id: existingEntry ? existingEntry.id : (form.dataset.entryId || createId('milk')),
      customerId,
      date,
      shift,
      litres,
      rate,
      amount,
      status: payload.status || (existingEntry ? existingEntry.status : 'pending'),
      note: String(payload.note || '').trim(),
      createdAt: existingEntry ? existingEntry.createdAt : new Date().toISOString()
    };

    if (!litres) {
      showToast('कृपया दूध की मात्रा दर्ज करें।');
      return;
    }

    const entryIndex = state.entries.findIndex((item) => item.id === entry.id);
    if (entryIndex >= 0) {
      state.entries[entryIndex] = { ...state.entries[entryIndex], ...entry };
      pushActivity('दूध रिकॉर्ड अपडेट हुआ', `${getCustomerName(customerId)} — ${litres} L`);
    } else {
      state.entries.unshift(entry);
      pushActivity('दूध रिकॉर्ड दर्ज हुआ', `${getCustomerName(customerId)} — ${litres} L`);
    }

    await persistData();
    form.reset();
    render();
    return;
  }

  if (formType === 'payment') {
    const customerId = payload.customerId;
    const amount = Number(payload.amount || 0);
    if (!customerId || !Number.isFinite(amount) || amount <= 0) {
      showToast('कृपया ग्राहक और राशि दर्ज करें।');
      return;
    }
    const editingId = form.dataset.paymentId || state.editingPaymentId;
    const existing = editingId ? state.payments.find((item) => item.id === editingId) : null;
    const payment = {
      id: existing ? existing.id : createId('pay'),
      customerId,
      date: payload.date || todayISO(),
      amount,
      method: payload.method || 'कैश',
      type: payload.type || 'payment',
      referenceId: String(payload.referenceId || '').trim(),
      note: String(payload.note || '').trim(),
      createdAt: existing ? (existing.createdAt || new Date().toISOString()) : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      reversed: existing ? Boolean(existing.reversed) : false
    };
    if (existing) {
      const index = state.payments.findIndex((item) => item.id === existing.id);
      if (index >= 0) state.payments[index] = payment;
    } else {
      state.payments.unshift(payment);
    }
    state.editingPaymentId = '';
    pushActivity(existing ? 'भुगतान अपडेट हुआ' : 'भुगतान दर्ज हुआ', `${getCustomerName(customerId)} — ${formatMoney(amount)}`);
    await persistData();
    form.reset();
    render();
    return;
  }

  if (formType === 'expense') {
    const amount = Number(payload.amount);
    const date = String(payload.date || '');
    if (!isValidISODate(date)) {
      showToast('कृपया सही तारीख चुनें।');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('कृपया 0 से ज़्यादा सही राशि दर्ज करें।');
      return;
    }
    let category = String(payload.category || '').trim();
    if (category === '__custom__') category = String(payload.customCategory || '').trim();
    if (!category) {
      showToast('कृपया खर्च की श्रेणी चुनें।');
      return;
    }
    if (category === 'Other' || category === 'अन्य') {
      const otherName = String(payload.otherName || '').trim();
      if (otherName) {
        if (payload.saveAsCategory === 'yes' && !state.expenseCategories.includes(otherName)) {
          state.expenseCategories.push(otherName);
        }
        category = otherName;
      }
    }
    const paymentStatus = payload.paymentStatus || 'Unpaid';
    const requestedPaid = paymentStatus === 'Unpaid' ? 0 : Number(payload.paidAmount || (paymentStatus === 'Paid' ? amount : 0));
    if (!Number.isFinite(requestedPaid) || requestedPaid < 0 || requestedPaid > amount) {
      showToast('चुकाई गई राशि खर्च से ज़्यादा या गलत नहीं हो सकती।');
      return;
    }
    const paidAmount = paymentStatus === 'Paid' ? amount : requestedPaid;
    const paymentMethod = String(payload.paymentMethod || '').trim();
    if (!paymentMethod) {
      showToast('कृपया भुगतान का तरीका चुनें।');
      return;
    }

    const editingId = form.dataset.expenseId || state.editingExpenseId;
    const existing = editingId ? state.expenses.find((item) => item.id === editingId) : null;
    const duplicate = !existing && state.expenses.some((item) =>
      !item.cancelled && item.date === date && item.category === category &&
      Number(item.amount) === amount && (item.paymentMethod || '') === paymentMethod
    );
    if (duplicate && !confirm('ऐसा खर्च पहले से दर्ज है। क्या आप फिर भी इसे जोड़ना चाहते हैं?')) return;

    const expense = {
      id: existing ? existing.id : createId('exp'),
      date,
      category,
      amount,
      description: String(payload.description || '').trim(),
      note: String(payload.note || '').trim(),
      paymentStatus: paidAmount >= amount ? 'Paid' : paidAmount > 0 ? 'Partially Paid' : 'Unpaid',
      paidAmount,
      remainingAmount: Number((amount - paidAmount).toFixed(2)),
      paymentMethod,
      receipt: state.pendingExpenseReceipt || (existing ? existing.receipt : null),
      cancelled: existing ? Boolean(existing.cancelled) : false,
      cancelledAt: existing ? existing.cancelledAt : null,
      createdAt: existing ? (existing.createdAt || new Date().toISOString()) : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (existing) {
      const index = state.expenses.findIndex((item) => item.id === existing.id);
      if (index >= 0) state.expenses[index] = expense;
    } else {
      state.expenses.unshift(expense);
    }
    state.expenseFormOpen = false;
    state.editingExpenseId = '';
    state.pendingExpenseReceipt = null;
    pushActivity(existing ? 'खर्च अपडेट हुआ' : 'खर्च दर्ज हुआ', `${expense.category} — ${formatMoney(amount)}`);
    await persistData();
    render();
    showToast(existing ? 'खर्च सफलतापूर्वक अपडेट हो गया।' : 'खर्च सफलतापूर्वक दर्ज हो गया।');
    return;
  }

  if (formType === 'settings') {
    state.settings = {
      ...state.settings,
      companyName: payload.companyName || 'DINKA Milk & Dairy',
      defaultRate: Number(payload.defaultRate || 60),
      city: payload.city || 'दिल्ली',
      phone: payload.phone || '+91 98765 43210'
    };

    pushActivity('सेटिंग अपडेट', state.settings.companyName);
    await persistData();
    render();
    showToast('सेटिंग सेव हो गई।');
  }
});

document.addEventListener('input', (event) => {
  if (event.target && event.target.matches('[data-business-report-filter="fromDate"], [data-business-report-filter="toDate"]')) {
    const key = event.target.dataset.businessReportFilter;
    state.businessReportFilters[key] = event.target.value;
    return;
  }

  if (event.target && event.target.matches('[data-delivery-customer-search]')) {
    state.deliverySearch = String(event.target.value || '');
    const selectedCustomer = getCustomerById(state.selectedDeliveryCustomerId);
    if (selectedCustomer && state.deliverySearch.trim().toLowerCase() !== String(selectedCustomer.name || '').trim().toLowerCase()) {
      state.selectedDeliveryCustomerId = '';
      state.deliveryShift = '';
    }
    state.deliverySearchOpen = true;
    const selectionStart = event.target.selectionStart;
    render();
    const restoredInput = document.querySelector('[data-delivery-customer-search]');
    if (restoredInput) {
      restoredInput.focus();
      restoredInput.setSelectionRange(selectionStart, selectionStart);
    }
    return;
  }

  if (event.target && event.target.closest('[data-form="delivery-record"]')) {
    updateDeliveryPreview(event.target.form || event.target.closest('form'));
    return;
  }

  if (event.target && event.target.matches('[data-customer-filter="search"]')) {
    state.customerFilters.search = String(event.target.value || '').trim().toLowerCase();
    const selectionStart = event.target.selectionStart;
    render();
    const restoredInput = document.querySelector('[data-customer-filter="search"]');
    if (restoredInput) {
      restoredInput.focus();
      restoredInput.setSelectionRange(selectionStart, selectionStart);
    }
    return;
  }

  if (event.target && event.target.matches('[data-ledger-filter="search"]')) {
    state.ledgerFilters.search = String(event.target.value || '').trim().toLowerCase();
    const selectionStart = event.target.selectionStart;
    render();
    const restoredInput = document.querySelector('[data-ledger-filter="search"]');
    if (restoredInput) {
      restoredInput.focus();
      restoredInput.setSelectionRange(selectionStart, selectionStart);
    }
    return;
  }

  if (event.target && event.target.matches('[data-expense-filter="search"]')) {
    state.expenseFilters.search = String(event.target.value || '').trim().toLowerCase();
    const selectionStart = event.target.selectionStart;
    render();
    const restoredInput = document.querySelector('[data-expense-filter="search"]');
    if (restoredInput) {
      restoredInput.focus();
      restoredInput.setSelectionRange(selectionStart, selectionStart);
    }
    return;
  }

  if (event.target && event.target.dataset.deliveryFilter === 'customer') {
    state.deliveryFilters.customer = String(event.target.value || '').trim().toLowerCase();
    const selectionStart = event.target.selectionStart;
    render();
    const restoredInput = document.querySelector('[data-delivery-filter="customer"]');
    if (restoredInput) {
      restoredInput.focus();
      restoredInput.setSelectionRange(selectionStart, selectionStart);
    }
    return;
  }

  if (event.target && event.target.matches('[data-business-report-filter="customer"]')) {
    state.businessReportFilters.customer = String(event.target.value || '');
    const selectionStart = event.target.selectionStart;
    render();
    const restoredInput = document.querySelector('[data-business-report-filter="customer"]');
    if (restoredInput) {
      restoredInput.focus();
      restoredInput.setSelectionRange(selectionStart, selectionStart);
    }
  }
});

document.addEventListener('keydown', (event) => {
  if (!event.target || !event.target.matches('[data-delivery-customer-search]')) return;
  if (event.key === 'Enter') {
    const customer = getDeliveryCustomerMatches(state.deliverySearch)[0];
    if (!customer) return;
    event.preventDefault();
    state.selectedDeliveryCustomerId = customer.id;
    state.deliverySearch = customer.name;
    state.deliverySearchOpen = false;
    const savedDelivery = state.deliveryRecords.find((record) =>
      record.customerId === customer.id && record.date === (state.deliveryDate || todayISO())
    );
    state.deliveryShift = (savedDelivery && savedDelivery.shift) || deliveryShiftsForCustomer(customer)[0] || 'morning';
    render();
  } else if (event.key === 'Escape') {
    state.deliverySearchOpen = false;
    render();
  }
});

document.addEventListener('change', async (event) => {
  if (event.target && event.target.matches('[data-expense-filter]')) {
    state.expenseFilters[event.target.dataset.expenseFilter] = event.target.value;
    if (event.target.dataset.expenseFilter === 'period' && event.target.value !== 'custom') {
      state.expenseFilters.fromDate = '';
      state.expenseFilters.toDate = '';
    }
    render();
    return;
  }

  if (event.target && event.target.matches('[data-expense-receipt]')) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.pendingExpenseReceipt = { name: file.name, type: file.type, dataUrl: reader.result };
    };
    reader.readAsDataURL(file);
    return;
  }

  if (event.target && event.target.matches('[data-delivery-date]')) {
    state.deliveryDate = event.target.value;
    render();
    return;
  }

  if (event.target && event.target.matches('[data-delivery-shift]')) {
    state.deliveryShift = event.target.value;
    render();
    return;
  }

  if (event.target && event.target.matches('[data-delivery-status]')) {
    const button = event.target.form.querySelector('[data-delivery-submit]');
    const quantity = event.target.form.elements.namedItem('actualQuantity');
    if (quantity && ['not-taken', 'missed'].includes(event.target.value)) quantity.value = '0';
    if (button) {
      const originalStatus = event.target.form.dataset.initialStatus || 'pending';
      button.textContent = event.target.value === 'pending'
        ? (originalStatus === 'pending' ? '✓ डिलीवरी पूरी करें' : 'बाकी रखें')
        : 'स्थिति सेव करें';
    }
    updateDeliveryPreview(event.target.form);
    return;
  }

  if (event.target && event.target.dataset.customerFilter && event.target.dataset.customerFilter !== 'search') {
    state.customerFilters[event.target.dataset.customerFilter] = event.target.value;
    render();
    return;
  }

  if (event.target && event.target.dataset.ledgerFilter) {
    state.ledgerFilters[event.target.dataset.ledgerFilter] = event.target.value;
    render();
    return;
  }

  if (event.target && event.target.matches('[data-customer-status]')) {
    event.target.disabled = true;
    await updateCustomerStatus(event.target.dataset.id, event.target.value);
    render();
    return;
  }

  if (event.target && event.target.matches('[data-customer-select]')) {
    state.editingCustomerId = event.target.value;
    render();
    return;
  }

  if (event.target && event.target.dataset.deliveryFilter) {
    state.deliveryFilters[event.target.dataset.deliveryFilter] = event.target.value;
    render();
    return;
  }

  if (event.target && event.target.dataset.businessReportFilter && event.target.dataset.businessReportFilter !== 'customer') {
    state.businessReportFilters[event.target.dataset.businessReportFilter] = event.target.value;
    if (event.target.dataset.businessReportFilter === 'fromDate' || event.target.dataset.businessReportFilter === 'toDate') {
      return;
    }
    render();
    return;
  }

  if (event.target && event.target.matches('[data-milk-customer]')) {
    updateMilkFormDefaults(event.target.form, event.target.value);
    return;
  }

  if (event.target && event.target.matches('[data-milk-shift]')) {
    updateMilkEntryStatus(event.target.form);
    return;
  }

  if (event.target && event.target.matches('[data-customer-schedule]')) {
    const daysField = event.target.form.querySelector('[data-schedule-days]');
    if (daysField) daysField.hidden = event.target.value !== 'custom';
    return;
  }

  if (event.target && event.target.id === 'import-file') {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error('बैकअप फाइल 10 MB से बड़ी है।');
      }
      const text = await file.text();
      const parsed = JSON.parse(text);
      const backupError = validateBackupPayload(parsed);
      if (backupError) throw new Error(backupError);

      state.customers = parsed.customers || [];
      state.entries = parsed.entries || [];
      state.deliveryRecords = parsed.deliveryRecords || [];
      state.payments = parsed.payments || [];
      state.expenses = parsed.expenses || [];
      state.activities = parsed.activities || [];
      state.settings = { ...state.settings, ...(parsed.settings || parsed.company || {}) };

      generateDailyEntries();
      await persistData();
      render();
      showToast('बैकअप सफलतापूर्वक रिस्टोर हुआ।');
    } catch (error) {
      console.error(error);
      showToast('बैकअप फाइल सही नहीं है।');
    } finally {
      event.target.value = '';
    }
  }
});

async function init() {
  if (appInitialized || !window.dinkaUser) return;
  appInitialized = true;
  dbName = `${legacyDbName}-${encodeURIComponent(window.dinkaUser.id)}`;
  await openDatabase();
  await migrateLegacyData();
  await loadDatabase();
  if (generateDailyEntries()) await persistData();
  state.observedBusinessDate = todayISO();
  bindLifecycleEvents();
  render();
  setInterval(async () => {
    const currentDate = todayISO();
    if (currentDate === state.observedBusinessDate) return;
    state.observedBusinessDate = currentDate;
    if (generateDailyEntries(currentDate)) await persistData();
    render();
  }, 60000);
}

function bindLifecycleEvents() {
  window.addEventListener('focus', refreshForBusinessDate);
  document.addEventListener('visibilitychange', refreshForBusinessDate);
}

async function refreshForBusinessDate() {
  const currentDate = todayISO();
  if (currentDate === state.observedBusinessDate) return;
  state.observedBusinessDate = currentDate;
  if (generateDailyEntries(currentDate)) await persistData();
  render();
}

function render() {
  renderNav();
  const pageContent = document.getElementById('page-content');
  if (!pageContent) return;

  if (state.page === 'dashboard') {
    pageContent.innerHTML = renderDashboardPage();
  } else if (state.page === 'customers') {
    pageContent.innerHTML = renderCustomersPage();
  } else if (state.page === 'customer-new') {
    pageContent.innerHTML = renderNewCustomerPage();
  } else if (state.page === 'customer-manage') {
    pageContent.innerHTML = renderOldCustomerManagementPage();
  } else if (state.page === 'customer-details') {
    pageContent.innerHTML = renderCustomerDetailsPage();
  } else if (state.page === 'ledger') {
    pageContent.innerHTML = renderLedgerPage();
  } else if (state.page === 'daily-milk') {
    state.page = 'delivery';
    pageContent.innerHTML = renderDeliveryPage();
  } else if (state.page === 'delivery') {
    pageContent.innerHTML = renderDeliveryPage();
  } else if (state.page === 'billing') {
    pageContent.innerHTML = renderBillingPage();
  } else if (state.page === 'payments') {
    pageContent.innerHTML = renderPaymentsPage();
  } else if (state.page === 'due') {
    pageContent.innerHTML = renderDuePage();
  } else if (state.page === 'expenses') {
    pageContent.innerHTML = renderExpensesPage();
  } else if (state.page === 'business-report') {
    pageContent.innerHTML = renderBusinessReportPage();
  } else if (state.page === 'reports') {
    pageContent.innerHTML = renderReportsPage();
  } else if (state.page === 'history') {
    pageContent.innerHTML = renderHistoryPage();
  } else if (state.page === 'backup') {
    pageContent.innerHTML = renderBackupPage();
  } else if (state.page === 'settings') {
    pageContent.innerHTML = renderSettingsPage();
  }

}

function renderNav() {
  const nav = document.getElementById('main-nav');
  if (!nav) return;

  let currentGroup = '';
  nav.innerHTML = NAV_ITEMS.map((item) => {
    const groupHeading = item.group !== currentGroup
      ? `<p class="nav-group-heading">${item.group}</p>`
      : '';
    currentGroup = item.group;
    const activeClass = state.page === item.key
      || (item.key === 'customers' && state.page.startsWith('customer-'))
      ? 'active'
      : '';
    return `${groupHeading}
      <button class="nav-item ${activeClass}" data-action="navigate" data-page="${item.key}">
        <span>${item.label}</span>
        <span class="nav-meta" aria-hidden="true">›</span>
      </button>
    `;
  }).join('');
}

function renderDashboardPage() {
  const today = todayISO();
  const todaysEntries = getEntriesForDate(today);
  const totalLitres = sumBy(todaysEntries, 'litres');
  const totalRevenue = sumBy(todaysEntries, 'amount');
  const totalPending = getDueCustomers().reduce((sum, item) => sum + item.balance, 0);
  const totalExpenses = sumBy(state.expenses.filter((expense) => expense.date === today), 'amount');
  const customerCount = state.customers.length;
  const latestPayment = sumBy(state.payments.filter((payment) => payment.date === today), 'amount');

  const topCustomers = [...state.customers]
    .map((customer) => ({
      ...customer,
      balance: calculateCustomerBalance(customer.id)
    }))
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 4);

  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">आज का काम</h2>
          <p class="page-subtitle">${formatDate(today)} • ${state.settings.companyName}</p>
        </div>
        <div class="btn-row">
          <button class="secondary" data-action="navigate" data-page="customers">+ ग्राहक</button>
          <button class="primary" data-action="navigate" data-page="delivery">+ दूध डिलीवरी</button>
        </div>
      </div>

      <div class="card-grid">
        <div class="metric-card">
          <div class="label">आज के ग्राहक</div>
          <p class="value">${state.customers.filter((customer) => normalizeCustomerStatus(customer.status) === 'active').length}</p>
          <div class="trend">● सक्रिय</div>
        </div>
        <div class="metric-card">
          <div class="label">आज का दूध</div>
          <p class="value">${formatLitres(totalLitres)}</p>
          <div class="trend">${formatMoney(totalRevenue)}</div>
        </div>
        <div class="metric-card">
          <div class="label">आज का संग्रह</div>
          <p class="value">${formatMoney(latestPayment)}</p>
          <div class="trend">${state.payments.filter((payment) => payment.date === today).length} भुगतान</div>
        </div>
        <div class="metric-card">
          <div class="label">कुल बकाया</div>
          <p class="value">${formatMoney(totalPending)}</p>
          <div class="trend">${state.customers.filter((customer) => calculateCustomerBalance(customer.id) > 0).length} ग्राहक</div>
        </div>
      </div>

      <div class="stack" style="grid-template-columns: 2fr 1fr;">
        <div class="panel">
          <div class="panel-header">
            <h3>शीर्ष ग्राहक</h3>
            <button class="ghost small" data-action="navigate" data-page="due">सभी देखें</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ग्राहक</th>
                  <th>क्षेत्र</th>
                  <th>दूध</th>
                  <th>बकाया</th>
                </tr>
              </thead>
              <tbody>
                ${topCustomers.length ? topCustomers.map((customer) => `
                  <tr>
                    <td>${customer.name}</td>
                    <td>${customer.area || '—'}</td>
                    <td>${formatLitres(getCustomerTotalLitres(customer.id, today))}</td>
                    <td>${formatMoney(customer.balance)}</td>
                  </tr>
                `).join('') : '<tr><td colspan="4"><div class="empty-state">कोई ग्राहक नहीं है।</div></td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <h3>त्वरित कार्य</h3>
          </div>
          <div class="stack">
            <button class="primary" data-action="navigate" data-page="customers">ग्राहक जोड़ें</button>
            <button class="secondary" data-action="navigate" data-page="delivery">दूध डिलीवरी दर्ज करें</button>
            <button class="secondary" data-action="navigate" data-page="payments">भुगतान दर्ज करें</button>
            <button class="secondary" data-action="navigate" data-page="expenses">खर्च जोड़ें</button>
            <div class="small-text">कुल ग्राहक: ${customerCount} • आज का खर्च: ${formatMoney(totalExpenses)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCustomersPage() {
  const filteredCustomers = getFilteredCustomers();

  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">ग्राहक प्रबंधन</h2>
          <p class="page-subtitle">नए ग्राहक जोड़ें, पुराने ग्राहकों को प्रबंधित करें और उनकी वर्तमान जानकारी देखें।</p>
        </div>
        <div class="btn-row">
          <button class="primary" data-action="navigate" data-page="customer-new">＋ नया ग्राहक जोड़ें</button>
          <button class="secondary" data-action="navigate" data-page="customer-manage">👥 पुराने ग्राहक प्रबंधित करें</button>
        </div>
      </div>

      ${state.customerNotice ? `<div class="customer-notice" role="status">${escapeHtml(state.customerNotice)}</div>` : ''}

      ${renderCustomerSummaryCards()}
      ${renderCustomerFilters()}
      ${renderCustomerList(filteredCustomers)}
    </div>
  `;
}

function renderNewCustomerPage() {
  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">नया ग्राहक जोड़ें</h2>
          <p class="page-subtitle">Milk &amp; Dairy सेवा के लिए ग्राहक की वर्तमान जानकारी दर्ज करें।</p>
        </div>
        <button class="secondary" data-action="navigate" data-page="customers">ग्राहक सूची पर वापस जाएं</button>
      </div>
      <div class="panel">
        <div class="panel-header"><h3>ग्राहक की जानकारी</h3><span class="small-text">Customer ID सेव करते समय अपने-आप बनेगी</span></div>
        ${renderCustomerForm()}
      </div>
    </div>
  `;
}

function renderOldCustomerManagementPage() {
  const customers = getFilteredCustomers();
  const selected = customers.find((customer) => customer.id === state.editingCustomerId) || null;
  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">पुराने ग्राहक प्रबंधित करें</h2>
          <p class="page-subtitle">ग्राहक खोजें, उनकी जानकारी चुनें और बदलाव सुरक्षित करें।</p>
        </div>
        <button class="secondary" data-action="navigate" data-page="customers">ग्राहक सूची पर वापस जाएं</button>
      </div>
      ${renderCustomerFilters()}
      <div class="panel">
        <div class="panel-header">
          <h3>ग्राहक चुनें</h3>
          <span class="small-text">${customers.length} ग्राहक</span>
        </div>
        <div class="field">
          <label for="customer-edit-select">ग्राहक (नाम या Customer ID)</label>
          <select id="customer-edit-select" data-customer-select>
            <option value="">ग्राहक चुनें</option>
            ${customers.map((customer) => `<option value="${escapeHtml(customer.id)}" ${selected && selected.id === customer.id ? 'selected' : ''}>${escapeHtml(customer.name)} — ${escapeHtml(customer.id)}</option>`).join('')}
          </select>
        </div>
        ${customers.length ? `<div class="customer-select-list">${customers.map((customer) => `
          <button class="customer-select-item ${selected && selected.id === customer.id ? 'selected' : ''}" data-action="select-customer-for-edit" data-id="${escapeHtml(customer.id)}">
            <span><strong>${escapeHtml(customer.name)}</strong><small>${escapeHtml(customer.id)} · ${escapeHtml(customer.mobile || 'मोबाइल नहीं')}</small></span>
            <span>${formatCustomerQuantity(customer.quantity)}</span>
          </button>
        `).join('')}</div>` : '<div class="empty-state">इस खोज या फ़िल्टर से कोई ग्राहक नहीं मिला।</div>'}
      </div>
      ${selected ? `
        <div class="panel">
          <div class="panel-header"><h3>ग्राहक की जानकारी संपादित करें</h3><span class="badge neutral">${escapeHtml(selected.id)}</span></div>
          ${renderCustomerForm(selected)}
        </div>
      ` : ''}
      ${renderCustomerList(customers, { management: true })}
    </div>
  `;
}

function renderCustomerForm(customer = null) {
  const selectedStatus = customer ? normalizeCustomerStatus(customer.status) : 'active';
  const selectedSchedule = customer ? customer.schedule || 'daily' : 'daily';
  const selectedShift = customer ? customer.shift || 'morning' : 'morning';
  const selectedDays = customer && Array.isArray(customer.deliveryDays) ? customer.deliveryDays.map(Number) : [];
  return `
    <form data-form="customer" ${customer ? `data-customer-id="${escapeHtml(customer.id)}"` : ''} class="stack customer-form">
      <div class="form-grid">
        ${customer ? `<div class="field"><label for="customer-id">Customer ID</label><input id="customer-id" value="${escapeHtml(customer.id)}" readonly /></div>` : ''}
        <div class="field"><label for="customer-name">ग्राहक का नाम *</label><input id="customer-name" name="name" value="${escapeHtml(customer ? customer.name : '')}" placeholder="जैसे: रामकिशन" required maxlength="120" /></div>
        <div class="field"><label for="customer-mobile">मोबाइल नंबर *</label><input id="customer-mobile" type="tel" name="mobile" value="${escapeHtml(customer ? customer.mobile : '')}" placeholder="98765 43210" required autocomplete="tel" /></div>
        <div class="field"><label for="customer-area">क्षेत्र *</label><input id="customer-area" name="area" value="${escapeHtml(customer ? customer.area : '')}" placeholder="जैसे: पश्चिम" required maxlength="120" /></div>
        <div class="field"><label for="customer-start-date">तारीख *</label><input id="customer-start-date" type="date" name="startDate" value="${escapeHtml(customer ? customer.startDate || todayISO() : todayISO())}" required /></div>
        <div class="field"><label for="customer-quantity">दूध की मात्रा (L) *</label><input id="customer-quantity" type="number" step="any" min="0.1" name="quantity" value="${customer ? escapeHtml(customer.quantity) : ''}" placeholder="1.5" required /></div>
        <div class="field"><label for="customer-rate">दर (₹/L) *</label><input id="customer-rate" type="text" inputmode="decimal" name="rate" value="${customer ? escapeHtml(customer.rate ?? state.settings.defaultRate) : escapeHtml(state.settings.defaultRate)}" placeholder="50.25" required /></div>
        <div class="field"><label for="customer-shift">शिफ्ट *</label><select id="customer-shift" name="shift" required>
          <option value="morning" ${selectedShift === 'morning' ? 'selected' : ''}>सुबह</option>
          <option value="evening" ${selectedShift === 'evening' ? 'selected' : ''}>शाम</option>
          <option value="both" ${selectedShift === 'both' ? 'selected' : ''}>सुबह और शाम</option>
        </select></div>
        <div class="field"><label for="customer-schedule">डिलीवरी शेड्यूल *</label><select id="customer-schedule" name="schedule" data-customer-schedule required>
          <option value="daily" ${selectedSchedule === 'daily' ? 'selected' : ''}>रोज़</option>
          <option value="alternate" ${selectedSchedule === 'alternate' ? 'selected' : ''}>एक दिन छोड़कर</option>
          <option value="custom" ${selectedSchedule === 'custom' ? 'selected' : ''}>कस्टम दिन</option>
        </select></div>
        <div class="field"><label for="customer-status">ग्राहक स्थिति *</label><select id="customer-status" name="status" required>
          <option value="active" ${selectedStatus === 'active' ? 'selected' : ''}>🟢 चालू</option>
          <option value="paused" ${selectedStatus === 'paused' ? 'selected' : ''}>🟡 कुछ समय के लिए रुका</option>
          <option value="stopped" ${selectedStatus === 'stopped' ? 'selected' : ''}>🔴 सेवा बंद</option>
        </select></div>
        <div class="field" data-schedule-days ${selectedSchedule === 'custom' ? '' : 'hidden'}><label for="customer-delivery-days">कस्टम डिलीवरी दिन</label><select id="customer-delivery-days" name="deliveryDays" multiple size="5">
          ${[['0','रविवार'],['1','सोमवार'],['2','मंगलवार'],['3','बुधवार'],['4','गुरुवार'],['5','शुक्रवार'],['6','शनिवार']].map(([value,label]) => `<option value="${value}" ${selectedDays.includes(Number(value)) ? 'selected' : ''}>${label}</option>`).join('')}
        </select></div>
        <div class="field customer-form-wide"><label for="customer-address">पता</label><input id="customer-address" name="address" value="${escapeHtml(customer ? customer.address : '')}" placeholder="घर का पता" maxlength="240" /></div>
        <div class="field customer-form-wide"><label for="customer-notes">नोट्स</label><textarea id="customer-notes" name="notes" placeholder="ग्राहक के बारे में महत्वपूर्ण जानकारी">${escapeHtml(customer ? customer.notes : '')}</textarea></div>
      </div>
      <div class="inline-actions">
        <button class="primary" type="submit">${customer ? '💾 बदलाव सेव करें' : 'ग्राहक जोड़ें'}</button>
        ${customer ? '<button class="secondary" type="button" data-action="view-customer" data-id="' + escapeHtml(customer.id) + '">👁️ ग्राहक देखें</button>' : ''}
      </div>
    </form>
  `;
}

function renderCustomerSummaryCards() {
  const total = state.customers.length;
  const active = state.customers.filter((customer) => normalizeCustomerStatus(customer.status) === 'active').length;
  const stopped = state.customers.filter((customer) => normalizeCustomerStatus(customer.status) !== 'active').length;
  const milkTotals = new Map();
  const paymentTotals = new Map();
  state.entries.forEach((entry) => milkTotals.set(entry.customerId, (milkTotals.get(entry.customerId) || 0) + Number(entry.amount || 0)));
  state.payments.forEach((payment) => paymentTotals.set(payment.customerId, (paymentTotals.get(payment.customerId) || 0) + Number(payment.amount || 0)));
  const paid = state.customers.filter((customer) => {
    const hasPaymentActivity = milkTotals.has(customer.id) || paymentTotals.has(customer.id);
    return hasPaymentActivity && (milkTotals.get(customer.id) || 0) - (paymentTotals.get(customer.id) || 0) <= 0;
  }).length;
  const due = state.customers.filter((customer) =>
    (milkTotals.get(customer.id) || 0) - (paymentTotals.get(customer.id) || 0) > 0
  ).length;
  const cards = [
    ['👥', 'कुल ग्राहक', total],
    ['🟢', 'सक्रिय ग्राहक', active],
    ['🟡', 'अस्थायी/बंद ग्राहक', stopped],
    ['✅', 'भुगतान पूरा', paid],
    ['⏳', 'भुगतान बाकी', due]
  ];
  return `<div class="customer-summary-grid">${cards.map(([icon, label, value]) => `
    <div class="metric-card customer-summary-card">
      <span class="customer-summary-icon" aria-hidden="true">${icon}</span>
      <div class="label">${label}</div>
      <p class="value">${value}</p>
    </div>
  `).join('')}</div>`;
}

function renderCustomerFilters() {
  const areas = [...new Set(state.customers.map((customer) => String(customer.area || '').trim()).filter(Boolean))].sort();
  const filters = state.customerFilters;
  return `
    <div class="panel customer-filter-panel">
      <div class="customer-filter-grid">
        <div class="field customer-search-field"><label for="customer-search">🔍 ग्राहक खोजें</label><input id="customer-search" type="search" data-customer-filter="search" value="${escapeHtml(filters.search)}" placeholder="नाम, मोबाइल या Customer ID" /></div>
        <div class="field"><label for="customer-area-filter">क्षेत्र</label><select id="customer-area-filter" data-customer-filter="area"><option value="">सभी क्षेत्र</option>${areas.map((area) => `<option value="${escapeHtml(area)}" ${filters.area === area ? 'selected' : ''}>${escapeHtml(area)}</option>`).join('')}</select></div>
        <div class="field"><label for="customer-shift-filter">शिफ्ट</label><select id="customer-shift-filter" data-customer-filter="shift"><option value="">सभी शिफ्ट</option><option value="morning" ${filters.shift === 'morning' ? 'selected' : ''}>सुबह</option><option value="evening" ${filters.shift === 'evening' ? 'selected' : ''}>शाम</option><option value="both" ${filters.shift === 'both' ? 'selected' : ''}>सुबह और शाम</option></select></div>
        <div class="field"><label for="customer-status-filter">ग्राहक स्थिति</label><select id="customer-status-filter" data-customer-filter="status"><option value="">सभी स्थितियां</option><option value="active" ${filters.status === 'active' ? 'selected' : ''}>🟢 चालू</option><option value="paused" ${filters.status === 'paused' ? 'selected' : ''}>🟡 कुछ समय के लिए रुका</option><option value="stopped" ${filters.status === 'stopped' ? 'selected' : ''}>🔴 सेवा बंद</option></select></div>
        <div class="field"><label for="customer-schedule-filter">डिलीवरी शेड्यूल</label><select id="customer-schedule-filter" data-customer-filter="schedule"><option value="">सभी शेड्यूल</option><option value="daily" ${filters.schedule === 'daily' ? 'selected' : ''}>रोज़</option><option value="alternate" ${filters.schedule === 'alternate' ? 'selected' : ''}>एक दिन छोड़कर</option><option value="custom" ${filters.schedule === 'custom' ? 'selected' : ''}>कस्टम दिन</option></select></div>
        <button class="secondary customer-clear-filters" data-action="clear-customer-filters">✕ फ़िल्टर हटाएं</button>
      </div>
    </div>
  `;
}

function renderCustomerList(customers, { management = false } = {}) {
  return `
    <div class="panel customer-list-panel">
      <div class="panel-header"><h3>ग्राहक सूची</h3><span class="small-text">${customers.length} ग्राहक</span></div>
      ${customers.length ? `
        <div class="table-wrap customer-desktop-list">
          <table class="customer-table">
            <thead><tr><th>Customer ID</th><th>ग्राहक</th><th>मोबाइल</th><th>क्षेत्र</th><th>मात्रा</th><th>दर</th><th>शिफ्ट</th><th>स्थिति</th><th>कार्रवाई</th></tr></thead>
            <tbody>${customers.map((customer) => `
              <tr>
                <td><strong>${escapeHtml(customer.id)}</strong></td>
                <td><strong>${escapeHtml(customer.name)}</strong></td>
                <td>${escapeHtml(customer.mobile || '—')}</td>
                <td>${escapeHtml(customer.area || '—')}</td>
                <td>${formatCustomerQuantity(customer.quantity)}</td>
                <td>${formatRate(customer.rate)}/L</td>
                <td>${translateShift(customer.shift)}</td>
                <td>${renderCustomerStatusSelect(customer)}</td>
                <td class="customer-actions">
                  <button class="ghost small" data-action="view-customer" data-id="${escapeHtml(customer.id)}">देखें</button>
                  <button class="secondary small" data-action="edit-customer" data-id="${escapeHtml(customer.id)}">संपादित करें</button>
                  ${management ? `<button class="danger small" data-action="delete-customer" data-id="${escapeHtml(customer.id)}">हटाएं</button>` : ''}
                </td>
              </tr>
            `).join('')}</tbody>
          </table>
        </div>
        <div class="customer-mobile-list">${customers.map((customer) => `
          <article class="customer-mobile-card">
            <div class="customer-mobile-heading"><div><strong>${escapeHtml(customer.name)}</strong><small>${escapeHtml(customer.id)} · ${escapeHtml(customer.mobile || 'मोबाइल नहीं')}</small></div>${renderCustomerStatusSelect(customer)}</div>
                <div class="customer-mobile-details"><span><small>क्षेत्र</small>${escapeHtml(customer.area || '—')}</span><span><small>मात्रा</small>${formatCustomerQuantity(customer.quantity)}</span><span><small>दर</small>${formatRate(customer.rate)}/L</span><span><small>शिफ्ट</small>${translateShift(customer.shift)}</span></div>
            <div class="customer-actions"><button class="ghost small" data-action="view-customer" data-id="${escapeHtml(customer.id)}">देखें</button><button class="secondary small" data-action="edit-customer" data-id="${escapeHtml(customer.id)}">संपादित करें</button>${management ? `<button class="danger small" data-action="delete-customer" data-id="${escapeHtml(customer.id)}">हटाएं</button>` : ''}</div>
          </article>
        `).join('')}</div>
      ` : '<div class="empty-state">कोई ग्राहक नहीं मिला। खोज या फ़िल्टर बदलकर देखें।</div>'}
    </div>
  `;
}

function renderCustomerStatusSelect(customer) {
  const status = normalizeCustomerStatus(customer.status);
  return `<select class="customer-status-select status-${status}" data-customer-status data-id="${escapeHtml(customer.id)}" aria-label="${escapeHtml(customer.name)} की स्थिति">
    <option value="active" ${status === 'active' ? 'selected' : ''}>🟢 चालू</option>
    <option value="paused" ${status === 'paused' ? 'selected' : ''}>🟡 कुछ समय के लिए रुका</option>
    <option value="stopped" ${status === 'stopped' ? 'selected' : ''}>🔴 सेवा बंद</option>
  </select>`;
}

function renderCustomerDetailsPage() {
  const customer = state.customers.find((item) => item.id === state.selectedCustomerId);
  if (!customer) {
    return `<div class="page"><div class="page-header"><div><h2 class="page-title">ग्राहक की जानकारी</h2></div><button class="secondary" data-action="navigate" data-page="customers">ग्राहक सूची पर वापस जाएं</button></div><div class="empty-state">यह ग्राहक नहीं मिला।</div></div>`;
  }
  const fields = [
    ['Customer ID', customer.id],
    ['ग्राहक का नाम', customer.name],
    ['मोबाइल नंबर', customer.mobile || '—'],
    ['क्षेत्र', customer.area || '—'],
    ['पता', customer.address || '—'],
    ['शुरुआत की तारीख', formatDate(customer.startDate)],
    ['दूध की मात्रा', formatCustomerQuantity(customer.quantity)],
    ['दर', `${formatRate(customer.rate)}/L`],
    ['शिफ्ट', translateShift(customer.shift)],
    ['डिलीवरी शेड्यूल', translateSchedule(customer.schedule)],
    ['ग्राहक स्थिति', customerStatusLabel(customer.status)],
    ['नोट्स', customer.notes || '—']
  ];
  const history = Array.isArray(customer.changeHistory) ? customer.changeHistory : [];
  return `
    <div class="page">
      <div class="page-header">
        <div><h2 class="page-title">${escapeHtml(customer.name)}</h2><p class="page-subtitle">Customer ID: ${escapeHtml(customer.id)}</p></div>
        <div class="btn-row"><button class="secondary" data-action="navigate" data-page="customers">ग्राहक सूची</button><button class="primary" data-action="edit-customer" data-id="${escapeHtml(customer.id)}">✏️ Edit Customer</button></div>
      </div>
      <div class="panel">
        <div class="panel-header"><h3>वर्तमान जानकारी</h3><span class="badge ${statusBadgeClass(customer.status)}">${customerStatusLabel(customer.status)}</span></div>
        <dl class="customer-detail-grid">${fields.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
      </div>
      <div class="panel">
        <div class="panel-header"><h3>पिछले बदलाव</h3><span class="small-text">${history.length} रिकॉर्ड</span></div>
        ${history.length ? `<ol class="customer-timeline">${history.map((item) => `
          <li><time>${formatDate(item.changedAt)}</time><div><strong>${escapeHtml(item.description || 'ग्राहक की जानकारी अपडेट हुई')}</strong>
            ${item.changes && item.changes.length ? `<ul>${item.changes.map((change) => `<li>${escapeHtml(customerFieldLabel(change.field))}: <strong>${escapeHtml(formatHistoryValue(change.field, change.from))}</strong> → <strong>${escapeHtml(formatHistoryValue(change.field, change.to))}</strong></li>`).join('')}</ul>` : ''}
          </div></li>
        `).join('')}</ol>` : '<div class="empty-state">इस ग्राहक के लिए अभी कोई पुराना बदलाव दर्ज नहीं है।</div>'}
      </div>
    </div>
  `;
}

function renderDailyMilkPage() {
  return renderDeliveryPage();
}

function getLedgerPeriodRange(period = 'month', customFrom = '', customTo = '') {
  const today = new Date(`${todayISO()}T12:00:00`);
  const pad = (value) => String(value).padStart(2, '0');
  const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (period === 'today') return [todayISO(), todayISO()];
  if (period === 'yesterday') {
    const date = new Date(today);
    date.setDate(date.getDate() - 1);
    return [iso(date), iso(date)];
  }
  if (period === 'week') {
    const start = new Date(today);
    start.setDate(start.getDate() - start.getDay());
    return [iso(start), iso(today)];
  }
  if (period === 'previous-month') {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0);
    return [iso(start), iso(end)];
  }
  if (period === 'custom') return [customFrom || '', customTo || ''];
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return [iso(start), iso(today)];
}

function isDateInRange(date, fromDate, toDate) {
  if (!date) return false;
  if (fromDate && date < fromDate) return false;
  if (toDate && date > toDate) return false;
  return true;
}

function getCustomerLedgerRows(customerId, fromDate = '', toDate = '') {
  const deliveryKeys = new Set();
  const rows = [];
  state.deliveryRecords.forEach((record) => {
    if (record.customerId !== customerId || !isDateInRange(record.date, fromDate, toDate)) return;
    const key = `${record.customerId}|${record.date}|${record.shift || ''}`;
    deliveryKeys.add(key);
    const delivered = record.actualQuantity !== null && record.actualQuantity !== undefined
      ? Number(record.actualQuantity)
      : 0;
    const required = record.expectedQuantity !== null && record.expectedQuantity !== undefined
      ? Number(record.expectedQuantity)
      : (record.requiredQuantity !== null && record.requiredQuantity !== undefined ? Number(record.requiredQuantity) : 0);
    const rate = record.actualRate !== null && record.actualRate !== undefined
      ? Number(record.actualRate)
      : (record.rate !== null && record.rate !== undefined ? Number(record.rate) : 0);
    const amount = record.amount !== null && record.amount !== undefined
      ? Number(record.amount)
      : Number((delivered * rate).toFixed(2));
    const rowStatus = record.status || (delivered > 0 ? 'delivered' : 'pending');
    if (rowStatus !== 'delivered') return;
    rows.push({
      id: record.id,
      date: record.date,
      shift: record.shift,
      required,
      delivered,
      rate,
      amount,
      status: rowStatus,
      deliveryTime: record.deliveryTime || '',
      note: record.note || ''
    });
  });
  state.entries.forEach((entry) => {
    if (entry.customerId !== customerId || !isDateInRange(entry.date, fromDate, toDate)) return;
    const key = `${entry.customerId}|${entry.date}|${entry.shift || ''}`;
    if (deliveryKeys.has(key)) return;
    const delivered = Number(entry.litres || 0);
    const rate = Number(entry.rate || 0);
    const rowStatus = entry.status || (delivered > 0 ? 'delivered' : 'pending');
    if (rowStatus !== 'delivered') return;
    rows.push({
      id: entry.id,
      date: entry.date,
      shift: entry.shift,
      required: Number(entry.requiredQuantity ?? entry.litres ?? 0),
      delivered,
      rate,
      amount: Number(entry.amount !== undefined ? entry.amount : delivered * rate),
      status: rowStatus,
      deliveryTime: entry.deliveryTime || '',
      note: entry.note || ''
    });
  });
  return rows.sort((a, b) => `${b.date} ${b.shift}`.localeCompare(`${a.date} ${a.shift}`));
}

function getCustomerLedgerPayments(customerId, fromDate = '', toDate = '') {
  return state.payments.filter((payment) =>
    payment.customerId === customerId
    && !payment.reversed
    && isDateInRange(payment.date, fromDate, toDate)
  );
}

function getCustomerLedgerTotals(customerId, fromDate = '', toDate = '') {
  const rows = getCustomerLedgerRows(customerId, fromDate, toDate);
  const payments = getCustomerLedgerPayments(customerId);
  const totalMilk = rows.reduce((sum, row) => sum + row.delivered, 0);
  const totalBill = rows.reduce((sum, row) => sum + row.amount, 0);
  const totalPayment = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const paid = Math.min(totalBill, totalPayment);
  const outstanding = Math.max(0, Number((totalBill - paid).toFixed(2)));
  const advance = Math.max(0, Number((totalPayment - paid).toFixed(2)));
  return { totalMilk, totalBill, totalPayment, paid, outstanding, advance, rows, payments };
}
function renderLedgerPage() {
  const filters = state.ledgerFilters;
  const [fromDate, toDate] = getLedgerPeriodRange(filters.period, filters.fromDate, filters.toDate);
  const areas = [...new Set(state.customers.map((customer) => String(customer.area || '').trim()).filter(Boolean))].sort();
  let ledgerCustomers = state.customers.filter((customer) => {
    const term = filters.search;
    const searchable = `${customer.name || ''} ${customer.id || ''} ${customer.mobile || ''}`.toLowerCase();
    if (term && !searchable.includes(term)) return false;
    if (filters.area && customer.area !== filters.area) return false;
    if (filters.shift && String(customer.shift || 'morning') !== filters.shift) return false;
    if (filters.status && normalizeCustomerStatus(customer.status) !== filters.status) return false;
    return true;
  }).map((customer) => ({ customer, ...getCustomerLedgerTotals(customer.id, fromDate, toDate) }));

  ledgerCustomers = ledgerCustomers.filter((item) => {
    if (!filters.paymentStatus) return true;
    if (filters.paymentStatus === 'paid') return item.outstanding === 0 && item.advance === 0;
    if (filters.paymentStatus === 'partial') return item.outstanding > 0 && item.paid > 0;
    if (filters.paymentStatus === 'due') return item.outstanding > 0;
    if (filters.paymentStatus === 'advance') return item.advance > 0;
    return true;
  });

  ledgerCustomers.sort((a, b) => {
    if (filters.sort === 'outstanding-asc') return a.outstanding - b.outstanding;
    if (filters.sort === 'name-asc') return String(a.customer.name).localeCompare(String(b.customer.name), 'hi');
    if (filters.sort === 'name-desc') return String(b.customer.name).localeCompare(String(a.customer.name), 'hi');
    if (filters.sort === 'latest-payment') return `${b.payments[0]?.date || ''}`.localeCompare(`${a.payments[0]?.date || ''}`);
    if (filters.sort === 'oldest-outstanding') return (a.outstanding ? a.rows[a.rows.length - 1]?.date || '9999' : '9999').localeCompare(b.outstanding ? b.rows[b.rows.length - 1]?.date || '9999' : '9999');
    return b.outstanding - a.outstanding;
  });

  const totalCustomers = ledgerCustomers.length;
  const totalBill = ledgerCustomers.reduce((sum, item) => sum + item.totalBill, 0);
  const totalPaid = ledgerCustomers.reduce((sum, item) => sum + item.totalPayment, 0);
  const totalOutstanding = ledgerCustomers.reduce((sum, item) => sum + item.outstanding, 0);
  const totalAdvance = ledgerCustomers.reduce((sum, item) => sum + item.advance, 0);

  let customerId = state.selectedCustomerId && getCustomerById(state.selectedCustomerId)
    ? state.selectedCustomerId
    : (ledgerCustomers[0]?.customer.id || state.customers[0]?.id || '');
  if (!getCustomerById(customerId)) customerId = '';
  state.selectedCustomerId = customerId;
  const customer = getCustomerById(customerId);
  const totals = customer ? getCustomerLedgerTotals(customerId, fromDate, toDate) : null;
  const editingPayment = state.editingPaymentId
    ? state.payments.find((payment) => payment.id === state.editingPaymentId)
    : null;

  return `
    <div class="page ledger-page">
      <div class="page-header"><div><h2 class="page-title">ग्राहक हिसाब-किताब</h2><p class="page-subtitle">डिलीवरी से बिल, भुगतान और बकाया — सब एक कनेक्टेड हिसाब में।</p></div></div>
      <div class="panel ledger-filter-panel">
        <div class="ledger-filter-grid">
          <div class="field ledger-search-field"><label for="ledger-search">🔍 खोजें</label><input id="ledger-search" type="search" data-ledger-filter="search" value="${escapeHtml(filters.search)}" placeholder="नाम, DINKA ID या मोबाइल" /></div>
          <div class="field"><label>क्षेत्र</label><select data-ledger-filter="area"><option value="">सभी क्षेत्र</option>${areas.map((area) => `<option value="${escapeHtml(area)}" ${filters.area === area ? 'selected' : ''}>${escapeHtml(area)}</option>`).join('')}</select></div>
          <div class="field"><label>शिफ्ट</label><select data-ledger-filter="shift"><option value="">सभी शिफ्ट</option><option value="morning" ${filters.shift === 'morning' ? 'selected' : ''}>सुबह</option><option value="evening" ${filters.shift === 'evening' ? 'selected' : ''}>शाम</option><option value="both" ${filters.shift === 'both' ? 'selected' : ''}>सुबह और शाम</option></select></div>
          <div class="field"><label>ग्राहक स्थिति</label><select data-ledger-filter="status"><option value="">सभी स्थितियां</option><option value="active" ${filters.status === 'active' ? 'selected' : ''}>चालू</option><option value="paused" ${filters.status === 'paused' ? 'selected' : ''}>अस्थायी बंद</option><option value="stopped" ${filters.status === 'stopped' ? 'selected' : ''}>स्थायी बंद</option></select></div>
          <div class="field"><label>भुगतान स्थिति</label><select data-ledger-filter="paymentStatus"><option value="">सभी</option><option value="paid" ${filters.paymentStatus === 'paid' ? 'selected' : ''}>पूरा भुगतान</option><option value="partial" ${filters.paymentStatus === 'partial' ? 'selected' : ''}>कुछ बाकी</option><option value="due" ${filters.paymentStatus === 'due' ? 'selected' : ''}>पूरा बाकी</option><option value="advance" ${filters.paymentStatus === 'advance' ? 'selected' : ''}>Advance</option></select></div>
          <div class="field"><label>अवधि</label><select data-ledger-filter="period"><option value="today" ${filters.period === 'today' ? 'selected' : ''}>आज</option><option value="yesterday" ${filters.period === 'yesterday' ? 'selected' : ''}>कल</option><option value="week" ${filters.period === 'week' ? 'selected' : ''}>इस सप्ताह</option><option value="month" ${filters.period === 'month' ? 'selected' : ''}>इस महीने</option><option value="previous-month" ${filters.period === 'previous-month' ? 'selected' : ''}>पिछला महीना</option><option value="custom" ${filters.period === 'custom' ? 'selected' : ''}>कस्टम</option></select></div>
          ${filters.period === 'custom' ? `<div class="field"><label>से</label><input type="date" data-ledger-filter="fromDate" value="${escapeHtml(filters.fromDate)}" /></div><div class="field"><label>तक</label><input type="date" data-ledger-filter="toDate" value="${escapeHtml(filters.toDate)}" /></div>` : ''}
          <div class="field"><label>क्रम</label><select data-ledger-filter="sort"><option value="outstanding-desc" ${filters.sort === 'outstanding-desc' ? 'selected' : ''}>बाकी अधिक पहले</option><option value="outstanding-asc" ${filters.sort === 'outstanding-asc' ? 'selected' : ''}>बाकी कम पहले</option><option value="name-asc" ${filters.sort === 'name-asc' ? 'selected' : ''}>नाम A-Z</option><option value="name-desc" ${filters.sort === 'name-desc' ? 'selected' : ''}>नाम Z-A</option><option value="latest-payment" ${filters.sort === 'latest-payment' ? 'selected' : ''}>नया भुगतान</option><option value="oldest-outstanding" ${filters.sort === 'oldest-outstanding' ? 'selected' : ''}>पुराना बकाया</option></select></div>
          <button class="secondary ledger-clear-filters" data-action="clear-ledger-filters">✕ फ़िल्टर हटाएं</button>
        </div>
      </div>
      <div class="ledger-summary-grid">
        ${[['👥','कुल ग्राहक',totalCustomers],['🧾','कुल बिल',formatMoney(totalBill)],['₹','कुल भुगतान',formatMoney(totalPaid)],['⏳','कुल बाकी',formatMoney(totalOutstanding)],['💰','कुल एडवांस',formatMoney(totalAdvance)]].map(([icon,label,value]) => `<div class="metric-card"><span class="customer-summary-icon">${icon}</span><div class="label">${label}</div><p class="value">${value}</p></div>`).join('')}
      </div>
      <div class="panel ledger-list-panel">
        <div class="panel-header"><h3>ग्राहक हिसाब सूची</h3><span class="small-text">${ledgerCustomers.length} ग्राहक · ${formatDate(fromDate)} से ${formatDate(toDate)}</span></div>
        <div class="table-wrap ledger-desktop-list"><table><thead><tr><th>ग्राहक</th><th>DINKA ID</th><th>क्षेत्र</th><th>कुल दूध</th><th>कुल बिल</th><th>Paid</th><th>बाकी</th><th>एडवांस</th><th>स्थिति</th><th>कार्रवाई</th></tr></thead><tbody>
        ${ledgerCustomers.length ? ledgerCustomers.map((item) => {
          const statusLabel = item.outstanding > 0 ? (item.paid > 0 ? 'कुछ बाकी' : 'पूरा बाकी') : (item.advance > 0 ? 'Advance' : 'पूरा भुगतान');
          return `<tr><td><strong>${escapeHtml(item.customer.name)}</strong><small class="ledger-mobile-mobile">${escapeHtml(item.customer.mobile || '')}</small></td><td>${escapeHtml(item.customer.id)}</td><td>${escapeHtml(item.customer.area || '—')}</td><td>${formatLitres(item.totalMilk)}</td><td>${formatMoney(item.totalBill)}</td><td>${formatMoney(item.paid)}</td><td><strong>${formatMoney(item.outstanding)}</strong></td><td>${formatMoney(item.advance)}</td><td><span class="status-badge ${item.outstanding > 0 ? 'status-pending' : 'status-delivered'}">${statusLabel}</span></td><td><button class="secondary small" data-action="select-ledger-customer" data-id="${escapeHtml(item.customer.id)}">देखें</button></td></tr>`;
        }).join('') : '<tr><td colspan="10"><div class="empty-state">इस फ़िल्टर में कोई ग्राहक नहीं मिला।</div></td></tr>'}
        </tbody></table></div>
      </div>
      ${customer && totals ? `
      <div class="ledger-detail-layout">
        <div class="panel ledger-profile-panel">
          <div class="panel-header"><div><h3>${escapeHtml(customer.name)}</h3><span class="small-text">${escapeHtml(customer.id)} · ${escapeHtml(customer.mobile || 'मोबाइल नहीं')} · ${escapeHtml(customer.area || 'क्षेत्र नहीं')}</span></div><span class="status-badge ${totals.outstanding > 0 ? 'status-pending' : 'status-delivered'}">${totals.outstanding > 0 ? formatMoney(totals.outstanding) + ' बाकी' : totals.advance > 0 ? formatMoney(totals.advance) + ' एडवांस' : 'हिसाब पूरा'}</span></div>
          <div class="ledger-detail-facts"><div><span>पता</span><strong>${escapeHtml(customer.address || '—')}</strong></div><div><span>शेड्यूल</span><strong>${escapeHtml(customerShiftLabel(customer))}</strong></div><div><span>स्थिति</span><strong>${customerStatusLabel(customer.status)}</strong></div><div><span>अवधि</span><strong>${formatDate(fromDate)} → ${formatDate(toDate)}</strong></div></div>
        </div>
        <div class="ledger-summary-grid ledger-detail-summary">
          ${[['कुल दूध',formatLitres(totals.totalMilk)],['कुल बिल',formatMoney(totals.totalBill)],['प्राप्त भुगतान',formatMoney(totals.paid)],['बाकी',formatMoney(totals.outstanding)],['एडवांस',formatMoney(totals.advance)]].map(([label,value]) => `<div class="metric-card"><div class="label">${label}</div><p class="value">${value}</p></div>`).join('')}
        </div>
        <div class="panel">
          <div class="panel-header"><h3>${editingPayment ? 'भुगतान अपडेट करें' : '+ भुगतान दर्ज करें'}</h3></div>
          <form data-form="payment" ${editingPayment ? `data-payment-id="${escapeHtml(editingPayment.id)}"` : ''} class="stack">
            <div class="form-grid">
              <input type="hidden" name="customerId" value="${escapeHtml(customerId)}" />
              <div class="field"><label>भुगतान तारीख</label><input type="date" name="date" value="${escapeHtml(editingPayment?.date || todayISO())}" required /></div>
              <div class="field"><label>राशि</label><input type="number" name="amount" min="0.01" step="0.01" value="${editingPayment ? escapeHtml(editingPayment.amount) : ''}" required /></div>
              <div class="field"><label>प्रकार</label><select name="type"><option value="payment" ${editingPayment?.type !== 'advance' ? 'selected' : ''}>नियमित भुगतान</option><option value="partial" ${editingPayment?.type === 'partial' ? 'selected' : ''}>आंशिक भुगतान</option><option value="due" ${editingPayment?.type === 'due' ? 'selected' : ''}>बाकी भुगतान</option><option value="advance" ${editingPayment?.type === 'advance' ? 'selected' : ''}>Advance</option></select></div>
              <div class="field"><label>भुगतान का तरीका</label><select name="method"><option ${editingPayment?.method === 'कैश' ? 'selected' : ''}>कैश</option><option ${editingPayment?.method === 'UPI' ? 'selected' : ''}>UPI</option><option ${editingPayment?.method === 'Bank Transfer' ? 'selected' : ''}>Bank Transfer</option><option ${editingPayment?.method === 'अन्य' ? 'selected' : ''}>अन्य</option></select></div>
              <div class="field"><label>Transaction / Reference ID</label><input type="text" name="referenceId" value="${escapeHtml(editingPayment?.referenceId || '')}" maxlength="100" /></div>
              <div class="field"><label>नोट</label><input type="text" name="note" value="${escapeHtml(editingPayment?.note || '')}" maxlength="500" /></div>
            </div>
            <div class="inline-actions"><button class="primary" type="submit">${editingPayment ? 'भुगतान अपडेट करें' : 'भुगतान सेव करें'}</button>${editingPayment ? '<button class="secondary" type="button" data-action="cancel-payment-edit">रद्द करें</button>' : ''}</div>
          </form>
        </div>
        <div class="panel">
          <div class="panel-header"><h3>दूध लेज़र</h3></div>
          <div class="table-wrap"><table><thead><tr><th>तारीख / समय</th><th>शिफ्ट</th><th>जरूरी</th><th>असली मिला</th><th>दर</th><th>राशि</th><th>स्थिति</th></tr></thead><tbody>
          ${totals.rows.length ? totals.rows.map((row) => {
            const status = row.delivered >= row.required && row.required > 0 ? 'पूरा' : row.delivered > 0 ? 'कम' : 'नहीं लिया';
            return `<tr><td>${formatDate(row.date)}${row.deliveryTime ? ` · ${escapeHtml(row.deliveryTime)}` : ''}</td><td>${row.shift === 'evening' ? 'शाम' : 'सुबह'}</td><td>${formatLitres(row.required)}</td><td>${formatLitres(row.delivered)}</td><td>${formatMoney(row.rate)}</td><td>${formatMoney(row.amount)}</td><td>${status}</td></tr>`;
          }).join('') : '<tr><td colspan="7"><div class="empty-state">चयनित अवधि में कोई डिलीवरी नहीं है।</div></td></tr>'}
          </tbody></table></div>
        </div>
        <div class="panel">
          <div class="panel-header"><h3>भुगतान इतिहास</h3></div>
          <div class="table-wrap"><table><thead><tr><th>तारीख</th><th>राशि</th><th>प्रकार</th><th>तरीका</th><th>Reference</th><th>नोट</th><th>कार्रवाई</th></tr></thead><tbody>
          ${totals.payments.length ? [...totals.payments].sort((a,b) => `${b.date}`.localeCompare(`${a.date}`)).map((payment) => `<tr><td>${formatDate(payment.date)}</td><td>${formatMoney(payment.amount)}</td><td>${payment.type === 'advance' ? 'एडवांस' : payment.type === 'partial' ? 'आंशिक' : payment.type === 'due' ? 'बाकी' : 'भुगतान'}</td><td>${escapeHtml(payment.method || 'कैश')}</td><td>${escapeHtml(payment.referenceId || '—')}</td><td>${escapeHtml(payment.note || '—')}</td><td><button class="secondary small" data-action="edit-payment" data-id="${escapeHtml(payment.id)}">Edit</button> <button class="danger small" data-action="reverse-payment" data-id="${escapeHtml(payment.id)}">Reverse</button></td></tr>`).join('') : '<tr><td colspan="7"><div class="empty-state">चयनित अवधि में कोई भुगतान नहीं है।</div></td></tr>'}
          </tbody></table></div>
        </div>
      </div>` : ''}
    </div>
  `;
}

function renderDeliveryPage() {
  const date = state.deliveryDate || todayISO();
  const allRows = getDeliveryRowsForDate(date);
  const rows = getFilteredDeliveryEntries(allRows);
  const selectedCustomer = getCustomerById(state.selectedDeliveryCustomerId);
  const selectedShift = state.deliveryShift || (selectedCustomer ? deliveryShiftsForCustomer(selectedCustomer)[0] : '');
  const selectedRecord = selectedCustomer && selectedShift
    ? findDeliveryRecord(selectedCustomer.id, date, selectedShift)
    : null;
  const customerSnapshot = selectedRecord || (selectedCustomer ? snapshotDeliveryCustomer(selectedCustomer) : null);
  const expectedQuantity = customerSnapshot ? Number(selectedRecord ? selectedRecord.expectedQuantity : selectedCustomer.quantity || 0) : 0;
  const expectedRate = customerSnapshot ? Number(selectedRecord ? selectedRecord.expectedRate : getDeliveryDefaultRate(selectedCustomer)) : 0;
  const actualQuantity = selectedRecord ? selectedRecord.actualQuantity : expectedQuantity;
  const actualRate = selectedRecord ? selectedRecord.actualRate : expectedRate;
  const deliveryStatus = selectedRecord ? selectedRecord.status : 'pending';
  const suggestions = state.deliverySearchOpen ? getDeliveryCustomerMatches(state.deliverySearch).slice(0, 8) : [];
  const areas = [...new Set([
    ...state.customers.map((customer) => customer.area),
    ...allRows.map((row) => row.area)
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const deliveredRows = allRows.filter((row) => row.status === 'delivered');
  const deliveredCount = deliveredRows.length;
  const totalCount = allRows.length;
  const progress = totalCount ? Math.round((deliveredCount / totalCount) * 100) : 0;
  const totalMilk = sumBy(deliveredRows, 'actualQuantity');
  const totalAmount = sumBy(deliveredRows, 'amount');
  const statusCounts = {
    pending: allRows.filter((row) => row.status === 'pending').length,
    delivered: deliveredCount,
    notTaken: allRows.filter((row) => row.status === 'not-taken').length,
    missed: allRows.filter((row) => row.status === 'missed').length
  };
  const rowMarkup = rows.map((row) => {
    const statusText = deliveryStatusLabel(row.status);
    const expected = `${formatCustomerQuantity(row.expectedQuantity)}`;
    const actual = row.status === 'pending' ? '—' : formatCustomerQuantity(row.actualQuantity);
    const rate = row.status === 'delivered' ? row.actualRate : row.expectedRate;
    return `
      <tr>
        <td><strong>${escapeHtml(row.customerName || '—')}</strong><small class="delivery-id">${escapeHtml(row.customerId)}</small></td>
        <td>${escapeHtml(row.area || '—')}</td>
        <td>${translateShift(row.shift)}</td>
        <td>${expected}</td>
        <td>${actual}</td>
        <td>${formatRate(rate)}/L</td>
        <td>${row.status === 'pending' ? '—' : formatMoney(row.amount)}</td>
        <td><span class="badge delivery-status-badge ${deliveryStatusClass(row.status)}">${statusText}</span></td>
        <td><button class="secondary small" data-action="select-delivery-record" data-id="${escapeHtml(row.id)}" data-customer-id="${escapeHtml(row.customerId)}" data-date="${escapeHtml(row.date)}" data-shift="${escapeHtml(row.shift)}">${row.status === 'pending' ? 'दर्ज करें' : 'देखें / बदलें'}</button></td>
      </tr>
    `;
  }).join('');

  const deliveryForm = selectedCustomer && customerSnapshot ? `
    <form class="delivery-action-form" data-form="delivery-record" data-existing-id="${escapeHtml(selectedRecord ? selectedRecord.id : '')}" data-initial-status="${escapeHtml(deliveryStatus)}">
      <input type="hidden" name="customerId" value="${escapeHtml(selectedCustomer.id)}" />
      <input type="hidden" name="date" value="${escapeHtml(date)}" />
      <input type="hidden" name="shift" value="${escapeHtml(selectedShift)}" />
      <div class="delivery-expected">
        <span>निर्धारित मात्रा</span><strong>${formatCustomerQuantity(expectedQuantity)}</strong>
        <span>निर्धारित दर</span><strong>${formatRate(expectedRate)}/L</strong>
      </div>
      <div class="delivery-edit-grid">
        <div class="field">
          <label for="delivery-quantity">आज दी गई मात्रा</label>
          <div class="delivery-input-unit"><input id="delivery-quantity" type="number" min="0" step="any" inputmode="decimal" name="actualQuantity" value="${escapeHtml(actualQuantity)}" required /><span>L</span></div>
          <small class="delivery-difference" data-delivery-difference data-expected-quantity="${escapeHtml(expectedQuantity)}">${getDeliveryDifferenceText(expectedQuantity, actualQuantity)}</small>
        </div>
        <div class="field">
          <label for="delivery-rate">आज की दर</label>
          <div class="delivery-input-unit"><span>₹</span><input id="delivery-rate" type="number" min="0" step="0.01" inputmode="decimal" name="actualRate" value="${escapeHtml(actualRate)}" required /></div>
          <small class="small-text">प्रति लीटर</small>
        </div>
        <div class="delivery-amount"><span>आज की राशि</span><strong data-delivery-amount>${formatMoney(Number(actualQuantity || 0) * Number(actualRate || 0))}</strong></div>
      </div>
      ${deliveryShiftsForCustomer(selectedCustomer).length > 1 ? `
        <div class="field delivery-shift-field"><label for="delivery-shift">शिफ्ट</label><select id="delivery-shift" data-delivery-shift><option value="morning" ${selectedShift === 'morning' ? 'selected' : ''}>सुबह</option><option value="evening" ${selectedShift === 'evening' ? 'selected' : ''}>शाम</option></select></div>
      ` : ''}
      <div class="delivery-save-row">
        <div class="field delivery-status-field">
          <label for="delivery-status">स्थिति</label>
          <select id="delivery-status" name="status" data-delivery-status>
            <option value="pending" ${deliveryStatus === 'pending' ? 'selected' : ''}>🟡 बाकी है</option>
            <option value="delivered" ${deliveryStatus === 'delivered' ? 'selected' : ''}>🟢 डिलीवरी हो गई</option>
            <option value="not-taken" ${deliveryStatus === 'not-taken' ? 'selected' : ''}>⚪ नहीं लिया</option>
            <option value="missed" ${deliveryStatus === 'missed' ? 'selected' : ''}>🔴 डिलीवरी छूटी</option>
          </select>
        </div>
        <button class="primary delivery-complete-button" type="submit" data-delivery-submit>${deliveryStatus === 'pending' ? '✓ डिलीवरी पूरी करें' : 'स्थिति सेव करें'}</button>
      </div>
      <details class="delivery-extra-details">
        <summary>समय और नोट (वैकल्पिक)</summary>
        <div class="delivery-extra-fields">
          <div class="field"><label for="delivery-time">डिलीवरी का समय</label><input id="delivery-time" type="time" name="deliveryTime" value="${escapeHtml(selectedRecord ? selectedRecord.deliveryTime || '' : '')}" /></div>
          <div class="field"><label for="delivery-note">नोट</label><input id="delivery-note" type="text" name="note" maxlength="300" value="${escapeHtml(selectedRecord ? selectedRecord.note || '' : '')}" placeholder="ज़रूरत हो तो लिखें" /></div>
        </div>
      </details>
    </form>
  ` : '<div class="delivery-select-prompt">डिलीवरी दर्ज करने के लिए पहले ग्राहक खोजें और चुनें।</div>';

  return `
    <div class="page delivery-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">दूध डिलीवरी</h2>
          <p class="page-subtitle">ग्राहकों की दूध डिलीवरी दर्ज करें और दिनवार रिकॉर्ड देखें।</p>
        </div>
      </div>

      <div class="delivery-summary-grid" aria-label="${formatDate(date)} की डिलीवरी का सार">
        <div class="delivery-summary-card"><span>कुल डिलीवरी</span><strong>${totalCount}</strong><small>निर्धारित ग्राहक</small></div>
        <div class="delivery-summary-card"><span>कुल दूध</span><strong>${formatLitres(totalMilk)}</strong><small>दी गई मात्रा</small></div>
        <div class="delivery-summary-card"><span>डिलीवरी हो गई</span><strong>${statusCounts.delivered}</strong><small>ग्राहक</small></div>
        <div class="delivery-summary-card"><span>बाकी है</span><strong>${statusCounts.pending}</strong><small>ग्राहक</small></div>
        <div class="delivery-summary-card"><span>नहीं लिया / छूटी</span><strong>${statusCounts.notTaken + statusCounts.missed}</strong><small>ग्राहक</small></div>
        <div class="delivery-summary-card"><span>कुल राशि</span><strong>${formatMoney(totalAmount)}</strong><small>दर्ज डिलीवरी</small></div>
      </div>

      <div class="delivery-workspace">
        <section class="panel delivery-entry-panel">
          <div class="delivery-step-heading">
            <span class="delivery-step-number">1</span>
            <div class="field"><label for="delivery-date">डिलीवरी की तारीख</label><input id="delivery-date" data-delivery-date type="date" value="${escapeHtml(date)}" required /></div>
          </div>
          <div class="delivery-step-heading delivery-search-step">
            <span class="delivery-step-number">2</span>
            <div class="field delivery-search-field">
              <label for="delivery-customer-search">ग्राहक खोजें</label>
              <input id="delivery-customer-search" type="search" data-delivery-customer-search autocomplete="off" value="${escapeHtml(state.deliverySearch)}" placeholder="नाम, Customer ID, मोबाइल या क्षेत्र" aria-controls="delivery-customer-results" aria-expanded="${suggestions.length > 0}" />
              ${state.deliverySearch ? '<button class="delivery-search-clear" type="button" aria-label="खोज साफ़ करें" data-action="clear-delivery-customer">×</button>' : ''}
              ${suggestions.length ? `<div class="delivery-search-results" id="delivery-customer-results" role="listbox">${suggestions.map((customer) => `
                <button type="button" class="delivery-search-result" role="option" data-action="select-delivery-customer" data-id="${escapeHtml(customer.id)}">
                  <strong>${escapeHtml(customer.id)} — ${escapeHtml(customer.name)}</strong>
                  <span>${escapeHtml(customer.area || 'क्षेत्र नहीं')} · ${escapeHtml(customer.mobile || 'मोबाइल नहीं')}</span>
                </button>
              `).join('')}</div>` : (state.deliverySearchOpen && state.deliverySearch.trim() ? '<div class="delivery-search-results delivery-search-empty">कोई ग्राहक नहीं मिला।</div>' : '')}
            </div>
          </div>

          ${customerSnapshot ? `
            <section class="delivery-customer-card" aria-label="चुने गए ग्राहक की जानकारी">
              <div class="delivery-customer-heading">
                <div><h3>${escapeHtml(customerSnapshot.customerName || selectedCustomer.name)}</h3><span>${escapeHtml(customerSnapshot.customerId || selectedCustomer.id)}</span></div>
                <span class="badge ${statusBadgeClass(customerSnapshot.customerStatus)}">${customerStatusLabel(customerSnapshot.customerStatus)}</span>
              </div>
              <div class="delivery-customer-facts">
                <span>📱 ${escapeHtml(customerSnapshot.mobile || 'मोबाइल नहीं')}</span>
                <span>📍 ${escapeHtml(customerSnapshot.area || 'क्षेत्र नहीं')}</span>
                <span>🥛 ${formatCustomerQuantity(expectedQuantity)}</span>
                <span>💰 ${formatRate(expectedRate)}/L</span>
                <span>🌅 ${translateShift(selectedShift)}</span>
                <span>📅 ${formatDeliverySchedule(customerSnapshot.schedule, customerSnapshot.deliveryDays)}</span>
                ${customerSnapshot.address ? `<span class="delivery-address">पता: ${escapeHtml(customerSnapshot.address)}</span>` : ''}
              </div>
            </section>
          ` : ''}

          <div class="delivery-today-heading"><span class="delivery-step-number">3</span><div><h3>आज की डिलीवरी</h3><p>निर्धारित जानकारी अपने-आप भरी गई है। ज़रूरत हो तभी बदलें।</p></div></div>
          ${deliveryForm}
        </section>
        <section class="delivery-progress-panel panel">
          <div><strong>${deliveredCount} / ${totalCount} डिलीवरी पूरी</strong><span>${progress}% पूरी</span></div>
          <div class="delivery-progress-track"><span style="width:${progress}%"></span></div>
        </section>
      </div>

      <section class="panel delivery-list-panel">
        <div class="panel-header delivery-list-heading">
          <div><h3>${formatDate(date)} की डिलीवरी</h3><span class="small-text">${rows.length} ग्राहक</span></div>
        </div>
        <div class="delivery-filters">
          <div class="field delivery-list-search"><label for="delivery-list-search">सूची में खोजें</label><input id="delivery-list-search" type="search" data-delivery-filter="customer" value="${escapeHtml(state.deliveryFilters.customer)}" placeholder="नाम, ID, मोबाइल या क्षेत्र" /></div>
          <div class="field"><label for="delivery-area-filter">क्षेत्र</label><select id="delivery-area-filter" data-delivery-filter="area"><option value="">सभी क्षेत्र</option>${areas.map((area) => `<option value="${escapeHtml(area)}" ${state.deliveryFilters.area === area ? 'selected' : ''}>${escapeHtml(area)}</option>`).join('')}</select></div>
          <div class="field"><label for="delivery-shift-filter">शिफ्ट</label><select id="delivery-shift-filter" data-delivery-filter="shift"><option value="">सभी शिफ्ट</option><option value="morning" ${state.deliveryFilters.shift === 'morning' ? 'selected' : ''}>सुबह</option><option value="evening" ${state.deliveryFilters.shift === 'evening' ? 'selected' : ''}>शाम</option></select></div>
          <div class="field"><label for="delivery-status-filter">डिलीवरी स्थिति</label><select id="delivery-status-filter" data-delivery-filter="status"><option value="">सभी स्थितियां</option><option value="pending" ${state.deliveryFilters.status === 'pending' ? 'selected' : ''}>🟡 बाकी है</option><option value="not-taken" ${state.deliveryFilters.status === 'not-taken' ? 'selected' : ''}>⚪ नहीं लिया</option><option value="missed" ${state.deliveryFilters.status === 'missed' ? 'selected' : ''}>🔴 डिलीवरी छूटी</option><option value="delivered" ${state.deliveryFilters.status === 'delivered' ? 'selected' : ''}>🟢 डिलीवरी हो गई</option></select></div>
          <div class="field"><label for="delivery-customer-status-filter">ग्राहक स्थिति</label><select id="delivery-customer-status-filter" data-delivery-filter="customerStatus"><option value="">सभी ग्राहक</option><option value="active" ${state.deliveryFilters.customerStatus === 'active' ? 'selected' : ''}>चालू</option><option value="paused" ${state.deliveryFilters.customerStatus === 'paused' ? 'selected' : ''}>रुका</option><option value="stopped" ${state.deliveryFilters.customerStatus === 'stopped' ? 'selected' : ''}>बंद</option></select></div>
          <div class="field"><label for="delivery-schedule-filter">डिलीवरी शेड्यूल</label><select id="delivery-schedule-filter" data-delivery-filter="schedule"><option value="">सभी शेड्यूल</option><option value="daily" ${state.deliveryFilters.schedule === 'daily' ? 'selected' : ''}>रोज़</option><option value="alternate" ${state.deliveryFilters.schedule === 'alternate' ? 'selected' : ''}>एक दिन छोड़कर</option><option value="custom" ${state.deliveryFilters.schedule === 'custom' ? 'selected' : ''}>कस्टम दिन</option></select></div>
        </div>
        <div class="table-wrap delivery-desktop-list">
          <table class="delivery-table">
            <thead><tr><th>ग्राहक</th><th>क्षेत्र</th><th>शिफ्ट</th><th>निर्धारित</th><th>दी गई</th><th>दर</th><th>राशि</th><th>स्थिति</th><th>कार्रवाई</th></tr></thead>
            <tbody>${rowMarkup || '<tr><td colspan="9"><div class="empty-state">इस तारीख के लिए कोई ग्राहक नहीं है।</div></td></tr>'}</tbody>
          </table>
        </div>
        <div class="delivery-mobile-list">${rows.length ? rows.map((row) => `
          <article class="delivery-mobile-card">
            <div class="delivery-mobile-card-heading"><div><strong>${escapeHtml(row.customerName || '—')}</strong><small>${escapeHtml(row.customerId)} · ${escapeHtml(row.area || 'क्षेत्र नहीं')}</small></div><span class="badge delivery-status-badge ${deliveryStatusClass(row.status)}">${deliveryStatusLabel(row.status)}</span></div>
            <div class="delivery-mobile-card-facts"><span>शिफ्ट <strong>${translateShift(row.shift)}</strong></span><span>निर्धारित <strong>${formatCustomerQuantity(row.expectedQuantity)}</strong></span><span>दी गई <strong>${row.status === 'pending' ? '—' : formatCustomerQuantity(row.actualQuantity)}</strong></span><span>दर <strong>${formatRate(row.status === 'delivered' ? row.actualRate : row.expectedRate)}/L</strong></span><span>राशि <strong>${row.status === 'pending' ? '—' : formatMoney(row.amount)}</strong></span></div>
            <button class="secondary delivery-mobile-action" data-action="select-delivery-record" data-id="${escapeHtml(row.id)}" data-customer-id="${escapeHtml(row.customerId)}" data-date="${escapeHtml(row.date)}" data-shift="${escapeHtml(row.shift)}">${row.status === 'pending' ? 'दूध दर्ज करें' : 'देखें / बदलें'}</button>
          </article>
        `).join('') : '<div class="empty-state">इस तारीख के लिए कोई ग्राहक नहीं है।</div>'}</div>
      </section>
    </div>
  `;
}

function renderBillingPage() {
  const selectedCustomer = state.selectedBillingCustomer || (state.customers[0] ? state.customers[0].id : '');
  const totalRows = filterEntriesByCustomerAndRange(selectedCustomer);
  const totalAmount = sumBy(totalRows, 'amount');

  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">बिलिंग</h2>
          <p class="page-subtitle">ग्राहक के सही बिल की गणना सभी रिकॉर्ड से करें।</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>बिल जनरेशन</h3>
        </div>
        <div class="form-grid">
          <div class="field"><label>ग्राहक</label><select id="billing-customer-select">${renderCustomerOptions(selectedCustomer)}</select></div>
          <div class="field"><label>शुरुआत</label><input id="billing-start" type="date" value="${monthStartISO()}" /></div>
          <div class="field"><label>अंत</label><input id="billing-end" type="date" value="${todayISO()}" /></div>
          <div class="field"><button class="primary" type="button" id="generate-bill-btn">बिल देखें</button></div>
        </div>
      </div>

      <div class="panel invoice-panel">
        <div class="panel-header">
          <h3>${getCustomerName(selectedCustomer)} का बिल</h3>
          <div class="btn-row">
            <button class="secondary" type="button" id="print-bill-btn">प्रिंट बिल</button>
            <span class="small-text">${formatMoney(totalAmount)}</span>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>तारीख</th>
                <th>शिफ्ट</th>
                <th>मात्रा</th>
                <th>दर</th>
                <th>राशि</th>
              </tr>
            </thead>
            <tbody>
              ${totalRows.length ? totalRows.map((entry) => `
                <tr>
                  <td>${formatDate(entry.date)}</td>
                  <td>${entry.shift || '—'}</td>
                  <td>${formatLitres(entry.litres)}</td>
                  <td>${formatMoney(entry.rate)}</td>
                  <td>${formatMoney(entry.amount)}</td>
                </tr>
              `).join('') : '<tr><td colspan="5"><div class="empty-state">इस अवधि में कोई बिल रिकॉर्ड नहीं है।</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderPaymentsPage() {
  const rows = state.payments;

  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">भुगतान</h2>
          <p class="page-subtitle">कैश, UPI, बैंकिंग और एडवांस भुगतान रिकॉर्ड करें।</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>नया भुगतान</h3>
        </div>
        <form data-form="payment" class="stack">
          <div class="form-grid">
            <div class="field"><label>ग्राहक</label><select name="customerId" required>${renderCustomerOptions()}</select></div>
            <div class="field"><label>तारीख</label><input type="date" name="date" value="${todayISO()}" /></div>
            <div class="field"><label>राशि</label><input type="number" step="0.1" name="amount" placeholder="5000" required /></div>
            <div class="field"><label>विधि</label><select name="method"><option>कैश</option><option>UPI</option><option>बैंक</option><option>अन्य</option></select></div>
            <div class="field"><label>प्रकार</label><select name="type"><option value="payment">भुगतान</option><option value="advance">एडवांस</option></select></div>
            <div class="field" style="grid-column: 1 / -1;"><label>नोट्स</label><textarea name="note" placeholder="किस बिल/माह का भुगतान है?"></textarea></div>
          </div>
          <div class="inline-actions"><button class="primary" type="submit">भुगतान सेव करें</button></div>
        </form>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>भुगतान इतिहास</h3>
          <span class="small-text">${formatMoney(sumBy(rows, 'amount'))}</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ग्राहक</th>
                <th>तारीख</th>
                <th>राशि</th>
                <th>विधि</th>
                <th>प्रकार</th>
                <th>नोट</th>
                <th>कार्रवाई</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length ? rows.map((payment) => `
                <tr>
                  <td>${getCustomerName(payment.customerId)}</td>
                  <td>${formatDate(payment.date)}</td>
                  <td>${formatMoney(payment.amount)}</td>
                  <td>${payment.method || 'कैश'}</td>
                  <td>${payment.type === 'advance' ? 'एडवांस' : 'भुगतान'}</td>
                  <td>${payment.note || '—'}</td>
                  <td><button class="danger small" data-action="delete-payment" data-id="${payment.id}">हटाएं</button></td>
                </tr>
              `).join('') : '<tr><td colspan="7"><div class="empty-state">कोई भुगतान रिकॉर्ड नहीं है।</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderDuePage() {
  const dueRows = getDueCustomers();

  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">बकाया</h2>
          <p class="page-subtitle">किस ग्राहक से कितना पैसा बकाया है देखें।</p>
        </div>
      </div>

      <div class="card-grid">
        <div class="metric-card">
          <div class="label">कुल बकाया</div>
          <p class="value">${formatMoney(sumBy(dueRows, 'balance'))}</p>
          <div class="trend">${dueRows.length} ग्राहक</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>ग्राहक बकाया सूची</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ग्राहक</th>
                <th>मोबाइल</th>
                <th>क्षेत्र</th>
                <th>दूध</th>
                <th>कुल देनदारी</th>
                <th>भुगतान</th>
                <th>बकाया</th>
              </tr>
            </thead>
            <tbody>
              ${dueRows.length ? dueRows.map((item) => `
                <tr>
                  <td>${item.customer.name}</td>
                  <td>${item.customer.mobile || '—'}</td>
                  <td>${item.customer.area || '—'}</td>
                  <td>${formatLitres(sumBy(item.entries, 'litres'))}</td>
                  <td>${formatMoney(item.totalMilk)}</td>
                  <td>${formatMoney(item.totalPayments)}</td>
                  <td><span class="badge ${item.balance > 0 ? 'warning' : 'success'}">${formatMoney(item.balance)}</span></td>
                </tr>
              `).join('') : '<tr><td colspan="7"><div class="empty-state">कोई बकाया नहीं है।</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderExpenseForm(expense, categories) {
  const existing = expense ? normalizeExpense(expense) : null;
  const categoryOptions = categories.filter((category) => category !== 'अन्य');
  return `
    <section class="panel expense-form-panel">
      <div class="panel-header"><h3>${existing ? 'खर्च Edit करें' : 'नया खर्च'}</h3><button class="secondary small" type="button" data-action="close-expense-form">✕ बंद करें</button></div>
      <form data-form="expense" ${existing ? `data-expense-id="${escapeHtml(existing.id)}"` : ''} class="stack">
        <div class="form-grid">
          <div class="field"><label>तारीख *</label><input type="date" name="date" value="${escapeHtml(existing?.date || todayISO())}" required></div>
          <div class="field"><label>खर्च की श्रेणी *</label><select name="category" required>
            <option value="">श्रेणी चुनें</option>
            ${categoryOptions.map((category) => `<option value="${escapeHtml(category)}" ${existing?.category === category ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}
            <option value="__custom__">+ अपना खर्च लिखें</option>
            <option value="Other" ${existing?.category === 'Other' || existing?.category === 'अन्य' ? 'selected' : ''}>Other</option>
          </select></div>
          <div class="field"><label>अपनी नई श्रेणी</label><input type="text" name="customCategory" placeholder="जैसे मशीन सफाई"></div>
          <div class="field"><label>राशि (₹) *</label><input type="number" min="0.01" step="0.01" name="amount" value="${existing ? existing.amount : ''}" placeholder="500" required></div>
          <div class="field"><label>Payment Status *</label><select name="paymentStatus" required>
            ${['Paid','Partially Paid','Unpaid'].map((status) => `<option ${existing ? (existing.paymentStatus === status ? 'selected' : '') : (status === 'Unpaid' ? 'selected' : '')}>${status}</option>`).join('')}
          </select></div>
          <div class="field"><label>चुकाई गई राशि (₹)</label><input type="number" min="0" step="0.01" name="paidAmount" value="${existing ? existing.paidAmount : '0'}"></div>
          <div class="field"><label>Payment Method *</label><select name="paymentMethod" required>
            <option value="">तरीका चुनें</option>
            ${['Cash','UPI','Bank','Credit','Other'].map((method) => `<option ${existing?.paymentMethod === method ? 'selected' : ''}>${method}</option>`).join('')}
          </select></div>
          <div class="field"><label>किसलिए खर्च हुआ?</label><input type="text" name="description" value="${escapeHtml(existing?.description || '')}" placeholder="Delivery के लिए पेट्रोल"></div>
          <div class="field" style="grid-column: 1 / -1;"><label>Note</label><textarea name="note" placeholder="अतिरिक्त विवरण">${escapeHtml(existing?.note || '')}</textarea></div>
          <div class="field" style="grid-column: 1 / -1;"><label>Receipt / Bill (optional)</label><input type="file" accept="image/*,.pdf" data-expense-receipt></div>
          <div class="field"><label>Other श्रेणी का नाम</label><input type="text" name="otherName" placeholder="मशीन सफाई"></div>
          <div class="field"><label>नई श्रेणी में save करें?</label><select name="saveAsCategory"><option value="no">सिर्फ इस expense में रखें</option><option value="yes">Save as Category</option></select></div>
        </div>
        <div class="inline-actions"><button class="primary" type="submit">${existing ? 'खर्च अपडेट करें' : 'खर्च सेव करें'}</button><button class="secondary" type="button" data-action="close-expense-form">रद्द करें</button></div>
      </form>
    </section>
  `;
}

function renderExpenseDetail(expense) {
  const item = normalizeExpense(expense);
  const receipt = item.receipt?.dataUrl
    ? `<a class="receipt-link" href="${item.receipt.dataUrl}" target="_blank" rel="noopener">रसीद देखें: ${escapeHtml(item.receipt.name || 'Receipt')}</a>`
    : '—';
  return `
    <section class="panel expense-detail-panel">
      <div class="panel-header"><h3>खर्च का पूरा विवरण</h3><button class="secondary small" type="button" data-action="close-expense-detail">बंद करें</button></div>
      <div class="expense-detail-grid">
        ${[['तारीख', formatDate(item.date)], ['श्रेणी', item.category], ['कुल राशि', formatMoney(item.amount)], ['चुकाया', formatMoney(item.paidAmount)], ['बाकी', formatMoney(item.remainingAmount)], ['स्थिति', item.paymentStatus], ['तरीका', item.paymentMethod || '—'], ['किसलिए', item.description || '—'], ['Note', item.note || '—'], ['Receipt', receipt], ['स्थिति रिकॉर्ड', item.cancelled ? 'Cancelled' : 'Active']].map(([label,value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join('')}
      </div>
    </section>
  `;
}

function renderExpenseList(rows) {
  const range = getExpenseDateRange(state.expenseFilters);
  let cancelledRows = state.expenses.filter((expense) =>
    expense.cancelled && expense.date >= range.fromDate && expense.date <= range.toDate
  ).map(normalizeExpense);
  if (state.expenseFilters.search) cancelledRows = cancelledRows.filter((expense) => `${expense.category || ''} ${expense.description || ''} ${expense.note || ''}`.toLowerCase().includes(state.expenseFilters.search));
  const allRows = [...rows, ...cancelledRows.filter((cancelled) => !rows.some((row) => row.id === cancelled.id))]
    .sort((a, b) => `${b.date}`.localeCompare(`${a.date}`));
  if (!allRows.length) return '<div class="empty-state">इस तारीख में कोई खर्च दर्ज नहीं है।<br><button class="primary small" type="button" data-action="open-expense-form">+ पहला खर्च जोड़ें</button></div>';
  return `<div class="table-wrap"><table class="expense-table"><thead><tr><th>तारीख</th><th>श्रेणी</th><th>किसलिए</th><th>Payment</th><th>स्थिति</th><th>राशि</th><th>कार्रवाई</th></tr></thead><tbody>${allRows.map((expense) => `
    <tr class="${expense.cancelled ? 'expense-cancelled-row' : ''}">
      <td>${formatDate(expense.date)}</td><td>${escapeHtml(expense.category || 'अन्य')}</td><td>${escapeHtml(expense.description || expense.note || '—')}</td>
      <td>${escapeHtml(expense.paymentMethod || '—')}</td>
      <td>${expense.cancelled ? '<span class="expense-status cancelled">Cancelled</span>' : `<span class="expense-status ${expense.paymentStatus === 'Paid' ? 'paid' : expense.paymentStatus === 'Partially Paid' ? 'partial' : 'unpaid'}">${expense.paymentStatus === 'Unpaid' ? `बाकी ${formatMoney(expense.remainingAmount)}` : expense.paymentStatus}</span>`}</td>
      <td><strong>${formatMoney(expense.amount)}</strong></td>
      <td>${expense.cancelled ? `<button class="secondary small" type="button" data-action="view-expense" data-id="${escapeHtml(expense.id)}">देखें</button>` : `<button class="secondary small" type="button" data-action="view-expense" data-id="${escapeHtml(expense.id)}">देखें</button> <button class="secondary small" type="button" data-action="edit-expense" data-id="${escapeHtml(expense.id)}">Edit</button> <button class="danger small" type="button" data-action="cancel-expense" data-id="${escapeHtml(expense.id)}">Cancel</button>`}</td>
    </tr>`).join('')}</tbody></table></div>`;
}

function renderCategoryAnalysis(summary) {
  return `<section class="panel"><div class="panel-header"><h3>Category-wise खर्च</h3></div>${summary.categoryRows.length ? `<div class="expense-analysis-list">${summary.categoryRows.map((item) => `<div class="expense-analysis-row"><div><strong>${escapeHtml(item.category)}</strong><span>${item.percentage}%</span></div><div class="expense-bar"><span style="width:${item.percentage}%"></span></div><b>${formatMoney(item.amount)}</b></div>`).join('')}</div><div class="expense-insight">सबसे ज्यादा खर्च: <strong>${escapeHtml(summary.highestCategory.category)}</strong> — ${formatMoney(summary.highestCategory.amount)}</div>` : '<div class="empty-state">इस अवधि में analysis के लिए कोई खर्च उपलब्ध नहीं है।</div>'}</section>`;
}

function renderDailyAnalysis(summary) {
  if (!summary.highestDay) return '<section class="panel"><div class="panel-header"><h3>Daily खर्च</h3></div><div class="empty-state">कोई दैनिक खर्च उपलब्ध नहीं है।</div></section>';
  const maxAmount = Math.max(...summary.dailyRows.map((item) => item.amount), 1);
  return `<section class="panel"><div class="panel-header"><h3>Daily खर्च</h3></div><div class="expense-analysis-list">${summary.dailyRows.map((item) => `<div class="expense-analysis-row"><div><strong>${formatDate(item.date)}</strong></div><div class="expense-bar"><span style="width:${(item.amount / maxAmount) * 100}%"></span></div><b>${formatMoney(item.amount)}</b></div>`).join('')}</div><div class="expense-insight">सबसे ज्यादा दिन: <strong>${formatDate(summary.highestDay.date)}</strong> — ${formatMoney(summary.highestDay.amount)}</div></section>`;
}

function renderPaymentMethodAnalysis(summary) {
  return `<section class="panel"><div class="panel-header"><h3>Payment Method</h3></div>${summary.paymentMethodRows.length ? `<div class="expense-method-list">${summary.paymentMethodRows.map((item) => `<div><span>${escapeHtml(item.method)}</span><strong>${formatMoney(item.amount)}</strong></div>`).join('')}</div>` : '<div class="empty-state">इस अवधि में payment data उपलब्ध नहीं है।</div>'}</section>`;
}

function getExpenseDateRange(filters = state.expenseFilters) {
  const today = new Date();
  const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let fromDate = todayISO();
  let toDate = todayISO();
  if (filters.period === 'week') {
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day);
    fromDate = iso(start);
    toDate = iso(today);
  } else if (filters.period === 'previous-week') {
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day - 7);
    fromDate = iso(start);
    const previousEnd = new Date(start);
    previousEnd.setDate(previousEnd.getDate() + 6);
    toDate = iso(previousEnd);
  } else if (filters.period === 'month') {
    fromDate = iso(new Date(today.getFullYear(), today.getMonth(), 1));
  } else if (filters.period === 'previous-month') {
    fromDate = iso(new Date(today.getFullYear(), today.getMonth() - 1, 1));
    toDate = iso(new Date(today.getFullYear(), today.getMonth(), 0));
  } else if (filters.period === 'year') {
    fromDate = iso(new Date(today.getFullYear(), 0, 1));
  } else if (filters.period === 'custom') {
    fromDate = filters.fromDate || todayISO();
    toDate = filters.toDate || todayISO();
  }
  return { fromDate, toDate };
}

function normalizeExpense(expense) {
  const amount = Number(expense.amount || 0);
  const paidAmount = expense.paidAmount !== undefined
    ? Number(expense.paidAmount)
    : expense.paymentStatus === 'Paid' ? amount : 0;
  const safePaid = Number.isFinite(paidAmount) ? Math.max(0, Math.min(amount, paidAmount)) : 0;
  return {
    ...expense,
    amount,
    paidAmount: safePaid,
    remainingAmount: Number((amount - safePaid).toFixed(2)),
    paymentStatus: safePaid >= amount ? 'Paid' : safePaid > 0 ? 'Partially Paid' : 'Unpaid'
  };
}

function calculateExpenseSummary(filters = state.expenseFilters) {
  const range = getExpenseDateRange(filters);
  if (!isValidISODate(range.fromDate) || !isValidISODate(range.toDate) || range.fromDate > range.toDate) {
    return { error: 'कृपया From Date और To Date की सही अवधि चुनें।', fromDate: range.fromDate, toDate: range.toDate,
      totalExpense: 0, totalPaid: 0, remaining: 0, categoryRows: [], dailyRows: [], paymentMethodRows: [],
      highestCategory: null, highestDay: null, rows: [] };
  }
  let rows = state.expenses
    .filter((expense) => !expense.cancelled && expense.date >= range.fromDate && expense.date <= range.toDate)
    .map(normalizeExpense);
  if (filters.search) {
    rows = rows.filter((expense) => `${expense.category || ''} ${expense.description || ''} ${expense.note || ''}`.toLowerCase().includes(filters.search));
  }
  if (filters.category) rows = rows.filter((expense) => expense.category === filters.category);
  if (filters.paymentMethod) rows = rows.filter((expense) => expense.paymentMethod === filters.paymentMethod);
  if (filters.paymentStatus) rows = rows.filter((expense) => expense.paymentStatus === filters.paymentStatus);
  if (filters.amountRange === 'under-1000') rows = rows.filter((expense) => expense.amount < 1000);
  if (filters.amountRange === '1000-5000') rows = rows.filter((expense) => expense.amount >= 1000 && expense.amount <= 5000);
  if (filters.amountRange === 'over-5000') rows = rows.filter((expense) => expense.amount > 5000);

  const totalExpense = sumBy(rows, 'amount');
  const totalPaid = sumBy(rows, 'paidAmount');
  const remaining = Number((totalExpense - totalPaid).toFixed(2));
  const categoryMap = new Map();
  const dayMap = new Map();
  const methodMap = new Map();
  rows.forEach((expense) => {
    const category = expense.category || 'अन्य';
    categoryMap.set(category, (categoryMap.get(category) || 0) + expense.amount);
    dayMap.set(expense.date, (dayMap.get(expense.date) || 0) + expense.amount);
    const method = expense.paymentMethod || 'अन्य';
    methodMap.set(method, (methodMap.get(method) || 0) + expense.amount);
  });
  const categoryRows = [...categoryMap].map(([category, amount]) => ({
    category, amount, percentage: totalExpense ? Number(((amount / totalExpense) * 100).toFixed(1)) : 0
  })).sort((a, b) => b.amount - a.amount);
  const dailyRows = [...dayMap].map(([date, amount]) => ({ date, amount })).sort((a, b) => a.date.localeCompare(b.date));
  const paymentMethodRows = [...methodMap].map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount);
  return {
    error: '', fromDate: range.fromDate, toDate: range.toDate, totalExpense, totalPaid, remaining,
    categoryRows, dailyRows, paymentMethodRows, rows,
    highestCategory: categoryRows[0] || null,
    highestDay: dailyRows.length ? dailyRows.reduce((best, day) => day.amount > best.amount ? day : best) : null
  };
}

function renderExpensesPage() {
  const filters = state.expenseFilters;
  const summary = calculateExpenseSummary(filters);
  const range = { fromDate: summary.fromDate, toDate: summary.toDate };
  const categories = [...new Set([...state.expenseCategories, ...state.expenses.map((item) => item.category).filter(Boolean)])];
  const editingExpense = state.editingExpenseId ? state.expenses.find((item) => item.id === state.editingExpenseId) : null;
  const detailExpense = state.expenseDetailId ? state.expenses.find((item) => item.id === state.expenseDetailId) : null;

  return `
    <div class="page expense-page">
      <div class="page-header">
        <div><h2 class="page-title">बिज़नेस खर्च</h2><p class="page-subtitle">दूध या ग्राहक हिसाब से अलग — सिर्फ आपके business खर्च का हिसाब।</p></div>
        <button class="primary" data-action="open-expense-form">${state.expenseFormOpen ? '+ खर्च फ़ॉर्म खुला है' : '+ खर्च जोड़ें'}</button>
      </div>

      <section class="panel expense-range-panel" aria-label="खर्च की तारीख अवधि">
        <div class="expense-range-header">
          <div class="expense-period-options">
            ${[['today','आज'],['week','इस सप्ताह'],['previous-week','पिछला सप्ताह'],['month','इस महीने'],['previous-month','पिछला महीना'],['year','इस साल'],['custom','Custom Range']].map(([key,label]) =>
              `<button type="button" class="${filters.period === key ? 'expense-period active' : 'expense-period'}" data-expense-filter="period" value="${key}">${label}</button>`
            ).join('')}
          </div>
        </div>
        ${filters.period === 'custom' ? `<div class="expense-custom-range"><div class="field"><label>From Date</label><input type="date" data-expense-filter="fromDate" value="${escapeHtml(filters.fromDate)}"></div><div class="field"><label>To Date</label><input type="date" data-expense-filter="toDate" value="${escapeHtml(filters.toDate)}"></div></div>` : ''}
      </section>

      ${summary.error ? `<div class="panel empty-state">${summary.error}</div>` : `
        <div class="expense-summary-grid">
          <div class="metric-card"><div class="label">💰 कुल खर्च</div><p class="value">${formatMoney(summary.totalExpense)}</p><div class="small-text">चुनी गई तारीखों में कुल खर्च</div></div>
          <div class="metric-card"><div class="label">💵 कुल भुगतान</div><p class="value">${formatMoney(summary.totalPaid)}</p><div class="small-text">अब तक चुकाया गया</div></div>
          <div class="metric-card"><div class="label">⚠️ बाकी भुगतान</div><p class="value">${formatMoney(summary.remaining)}</p><div class="small-text">${summary.remaining === 0 ? 'कोई भुगतान बाकी नहीं' : 'अभी देना बाकी'}</div></div>
          <div class="metric-card"><div class="label">🏆 सबसे ज्यादा खर्च</div><p class="value ${summary.highestCategory ? 'expense-card-category' : ''}">${summary.highestCategory ? escapeHtml(summary.highestCategory.category) : '—'}</p><div class="small-text">${summary.highestCategory ? `${formatMoney(summary.highestCategory.amount)} • सबसे ज्यादा पैसा इसी पर गया` : 'इस अवधि में खर्च उपलब्ध नहीं'}</div></div>
          <div class="metric-card"><div class="label">📊 खर्च का बड़ा हिस्सा</div><p class="value">${summary.highestCategory ? `${escapeHtml(summary.highestCategory.category)} — ${summary.highestCategory.percentage}%` : '—'}</p><div class="small-text">कुल खर्च में सबसे बड़ा हिस्सा</div></div>
        </div>
      `}

      ${state.expenseFormOpen ? renderExpenseForm(editingExpense, categories) : ''}
      ${detailExpense ? renderExpenseDetail(detailExpense) : ''}

      <section class="panel expense-list-panel">
        <div class="panel-header"><h3>खर्च सूची</h3><span class="small-text">${formatMoney(summary.totalExpense)}</span></div>
        <div class="expense-filter-grid">
          <div class="field expense-search-field"><label>🔍 खोजें</label><input type="search" data-expense-filter="search" value="${escapeHtml(filters.search)}" placeholder="श्रेणी, कारण या नोट"></div>
          <div class="field"><label>श्रेणी</label><select data-expense-filter="category"><option value="">सभी श्रेणी</option>${categories.map((category) => `<option value="${escapeHtml(category)}" ${filters.category === category ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}</select></div>
          <div class="field"><label>भुगतान तरीका</label><select data-expense-filter="paymentMethod"><option value="">सभी तरीका</option>${['Cash','UPI','Bank','Credit','Other'].map((method) => `<option ${filters.paymentMethod === method ? 'selected' : ''}>${method}</option>`).join('')}</select></div>
          <div class="field"><label>भुगतान स्थिति</label><select data-expense-filter="paymentStatus"><option value="">सभी स्थिति</option>${['Paid','Partially Paid','Unpaid'].map((status) => `<option ${filters.paymentStatus === status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
          <div class="field"><label>राशि सीमा</label><select data-expense-filter="amountRange"><option value="">सभी राशि</option><option value="under-1000" ${filters.amountRange === 'under-1000' ? 'selected' : ''}>₹0 – ₹1,000</option><option value="1000-5000" ${filters.amountRange === '1000-5000' ? 'selected' : ''}>₹1,000 – ₹5,000</option><option value="over-5000" ${filters.amountRange === 'over-5000' ? 'selected' : ''}>₹5,000+</option></select></div>
        </div>
        ${renderExpenseList(summary.rows)}
      </section>

      ${summary.rows.length ? `
        <div class="expense-analysis-grid">
          ${renderCategoryAnalysis(summary)}
          ${renderDailyAnalysis(summary)}
          ${renderPaymentMethodAnalysis(summary)}
        </div>
      ` : '<section class="panel empty-state">इस अवधि में analysis के लिए कोई खर्च उपलब्ध नहीं है।</section>'}
    </div>
  `;
}

function renderReportsPage() {
  const totalRevenue = sumBy(state.entries, 'amount');
  const totalCollection = sumBy(state.payments, 'amount');
  const totalExpenses = sumBy(state.expenses, 'amount');
  const totalDue = sumBy(getDueCustomers(), 'balance');
  const totalLitres = sumBy(state.entries, 'litres');

  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">रिपोर्ट</h2>
          <p class="page-subtitle">दैनिक और मासिक दृश्यण देखें।</p>
        </div>
      </div>

      <div class="card-grid">
        <div class="metric-card"><div class="label">कुल दूध</div><p class="value">${formatLitres(totalLitres)}</p></div>
        <div class="metric-card"><div class="label">कुल राजस्व</div><p class="value">${formatMoney(totalRevenue)}</p></div>
        <div class="metric-card"><div class="label">कुल संग्रह</div><p class="value">${formatMoney(totalCollection)}</p></div>
        <div class="metric-card"><div class="label">कुल खर्च</div><p class="value">${formatMoney(totalExpenses)}</p></div>
        <div class="metric-card"><div class="label">कुल बकाया</div><p class="value">${formatMoney(totalDue)}</p></div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>मासिक सारांश</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ग्राहक</th>
                <th>दूध</th>
                <th>राजस्व</th>
                <th>भुगतान</th>
                <th>बकाया</th>
              </tr>
            </thead>
            <tbody>
              ${state.customers.length ? state.customers.map((customer) => {
                  const totalMilk = sumBy(state.entries.filter((e) => e.customerId === customer.id), 'litres');
                  const totalRevenueForCustomer = sumBy(state.entries.filter((e) => e.customerId === customer.id), 'amount');
                  const totalPaymentsForCustomer = sumBy(state.payments.filter((p) => p.customerId === customer.id), 'amount');
                  const balance = calculateCustomerBalance(customer.id);
                  return `
                    <tr>
                      <td>${customer.name}</td>
                      <td>${formatLitres(totalMilk)}</td>
                      <td>${formatMoney(totalRevenueForCustomer)}</td>
                      <td>${formatMoney(totalPaymentsForCustomer)}</td>
                      <td>${formatMoney(balance)}</td>
                    </tr>
                  `;
              }).join('') : '<tr><td colspan="5"><div class="empty-state">कोई डेटा नहीं है।</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderBusinessReportPage() {
  const filters = state.businessReportFilters;
  const range = getBusinessReportDateRange(filters);
  const fromDate = range.fromDate;
  const toDate = range.toDate;
  const report = calculateBusinessReport({ ...filters, fromDate, toDate });
  const periodOptions = [
    ['today', 'आज'], ['week', 'इस सप्ताह'], ['previous-week', 'पिछला सप्ताह'],
    ['month', 'इस महीने'], ['previous-month', 'पिछला महीना'],
    ['year', 'इस साल'], ['custom', 'Custom Range']
  ];
  const statusLabel = report.netResult > 0
    ? '🟢 बिज़नेस लाभ में है'
    : report.netResult < 0
      ? '🔴 बिज़नेस नुकसान में है'
      : '🟡 इस अवधि में कोई Net बचत नहीं';

  return `
    <div class="page business-report-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">बिज़नेस रिपोर्ट</h2>
          <p class="page-subtitle">चुनी अवधि का साफ़ Period Performance Dashboard · क्षेत्र के अनुसार अलग-अलग नहीं · Net Result = बिक्री − खर्च</p>
        </div>
      </div>

      <section class="panel expense-range-panel business-report-filters" aria-label="बिज़नेस रिपोर्ट फ़िल्टर">
        <div class="expense-range-header">
          <div class="expense-period-options">
            ${periodOptions.map(([key, label]) => `<button type="button" class="${(filters.period || 'month') === key ? 'expense-period active' : 'expense-period'}" data-business-report-filter="period" data-period="${key}" value="${key}">${label}</button>`).join('')}
          </div>
          <button class="secondary small" type="button" data-action="clear-business-report-filters">Reset</button>
        </div>
        ${filters.period === 'custom'
          ? `<div class="expense-custom-range business-report-custom-range">
              <div class="field"><label for="business-report-from">From Date</label><input id="business-report-from" type="date" data-business-report-filter="fromDate" value="${escapeHtml(filters.fromDate || '')}"></div>
              <div class="field"><label for="business-report-to">To Date</label><input id="business-report-to" type="date" data-business-report-filter="toDate" value="${escapeHtml(filters.toDate || '')}"></div>
              <div class="inline-actions"><button class="primary small" type="button" data-action="apply-business-report-custom-range">रिपोर्ट देखें</button></div>
            </div>`
          : ''}
        <div class="business-report-selected-range">रिपोर्ट अवधि: ${formatDate(fromDate)} - ${formatDate(toDate)}</div>
      </section>

      ${report.error ? `<div class="empty-state" role="alert">${escapeHtml(report.error)}</div>` : ''}

      <section class="business-report-section" aria-label="ग्राहक स्थिति">
        <div class="panel-header"><h3>👥 Customer Overview</h3></div>
        <div class="business-report-metrics">
          ${renderBusinessReportMetric('कुल ग्राहक', report.totalCustomers, '')}
          ${renderBusinessReportMetric('Active ग्राहक', report.activeCustomers, '')}
          ${renderBusinessReportMetric('कुछ दिनों के लिए बंद', report.pausedCustomers, '')}
          ${renderBusinessReportMetric('Inactive / Closed', report.stoppedCustomers, '')}
          ${renderBusinessReportMetric('नए ग्राहक', report.newCustomers, '')}
        </div>
      </section>

      <section class="business-report-section" aria-label="Sales और Payment">
        <div class="panel-header"><h3>💰 Sales &amp; Payment</h3></div>
        <div class="business-report-metrics">
          ${renderBusinessReportMetric('कुल बिक्री', formatMoney(report.totalSales), '')}
          ${renderBusinessReportMetric('प्राप्त भुगतान', formatMoney(report.totalReceived), '')}
          ${renderBusinessReportMetric('बाकी भुगतान', formatMoney(report.outstandingAmount), '')}
          ${renderBusinessReportMetric('पूरी तरह भुगतान करने वाले ग्राहक', report.fullyPaidCustomers, 'ग्राहक')}
          ${renderBusinessReportMetric('बाकी वाले ग्राहक', report.outstandingCustomers, 'ग्राहक')}
          ${renderBusinessReportMetric('Collection %', `${report.collectionPercent}%`, '')}
        </div>
      </section>

      <section class="business-report-section">
        <div class="panel-header"><h3>🥛 Milk Performance</h3></div>
        <div class="business-report-metrics milk-metrics">
          ${renderBusinessReportMetric('कुल दूध बिका', formatLitres(report.totalMilk), 'Actual delivered quantity')}
          ${renderBusinessReportMetric('सुबह का दूध', formatLitres(report.morningMilk), '')}
          ${renderBusinessReportMetric('शाम का दूध', formatLitres(report.eveningMilk), '')}
          ${renderBusinessReportMetric('औसत दूध / दिन', formatLitres(report.averageMilkPerDay), '')}
          ${renderBusinessReportMetric('सबसे ज्यादा दूध', formatLitres(report.highestMilk), report.highestMilkDate ? formatDate(report.highestMilkDate) : '')}
        </div>
      </section>

      <section class="business-report-section">
        <div class="panel-header"><h3>💸 Business Expense</h3></div>
        <div class="business-report-metrics milk-metrics">
          ${renderBusinessReportMetric('कुल खर्च', formatMoney(report.totalExpenses), '')}
          ${renderBusinessReportMetric('भुगतान किया गया खर्च', formatMoney(report.paidExpenses), '')}
          ${renderBusinessReportMetric('बाकी खर्च', formatMoney(report.remainingExpenses), '')}
          ${renderBusinessReportMetric('सबसे बड़ा खर्च', report.expenseCategories[0] ? formatMoney(report.expenseCategories[0].amount) : formatMoney(0), report.expenseCategories[0] ? escapeHtml(report.expenseCategories[0].category) : '')}
        </div>
      </section>

      <section class="business-report-section">
        <div class="panel-header"><h3>📊 Business Result</h3></div>
        <div class="business-report-metrics">
          ${renderBusinessReportMetric('कुल बिक्री', formatMoney(report.totalSales), '')}
          ${renderBusinessReportMetric('कुल बिज़नेस खर्च', formatMoney(report.totalExpenses), '')}
          ${renderBusinessReportMetric('Net Result', formatMoney(report.netResult), '')}
          ${renderBusinessReportMetric('Expense Ratio', `${report.expenseRatio}%`, '')}
        </div>
      </section>

      <div class="business-result-banner ${report.netResult > 0 ? 'profit' : report.netResult < 0 ? 'loss' : 'neutral'}">
        ${escapeHtml(statusLabel)}
        ${report.netResult !== 0 ? `<div class="business-status-amount">${formatMoney(Math.abs(report.netResult))}</div>` : ''}
      </div>

      <div class="business-report-columns">
        ${renderBusinessReportStatusPanel(report)}
        ${renderBusinessReportExpensePanel(report)}
      </div>
      ${renderBusinessReportDailyChart(report)}
    </div>
  `;
}

function renderBusinessReportCustomerName(customer) {
  const name = escapeHtml(customer.name);
  const id = escapeHtml(customer.id);
  return getCustomerById(customer.id)
    ? `<button class="report-customer-link" data-action="view-customer" data-id="${id}">${name}<small>${id}</small></button>`
    : `<strong>${name}<small class="small-text">${id}</small></strong>`;
}

function renderBusinessReportDailyChart(report) {
  if (!report.dailyRows.length) return '';
  const maxMilk = Math.max(...report.dailyRows.map((day) => day.milk), 1);
  const maxSales = Math.max(...report.dailyRows.map((day) => day.sales), 1);
  return `
    <div class="business-report-columns">
      <section class="panel business-report-chart-panel">
        <div class="panel-header"><h3>दूध की दैनिक प्रवृत्ति</h3><span class="small-text">दिनवार लीटर</span></div>
        <div class="business-report-chart" aria-label="दूध की दैनिक प्रवृत्ति">
          ${report.dailyRows.map((day) => `
            <div class="business-report-chart-row">
              <span>${formatDate(day.date)}</span>
              <div class="business-report-chart-track"><span style="width:${(day.milk / maxMilk) * 100}%"></span></div>
              <strong>${formatLitres(day.milk)}</strong>
            </div>
          `).join('')}
        </div>
      </section>
      <section class="panel business-report-chart-panel">
        <div class="panel-header"><h3>दैनिक बिक्री प्रवृत्ति</h3><span class="small-text">दिनवार राशि</span></div>
        <div class="business-report-chart" aria-label="दैनिक बिक्री प्रवृत्ति">
          ${report.dailyRows.map((day) => `
            <div class="business-report-chart-row">
              <span>${formatDate(day.date)}</span>
              <div class="business-report-chart-track sales"><span style="width:${(day.sales / maxSales) * 100}%"></span></div>
              <strong>${formatMoney(day.sales)}</strong>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `;
}

function getBusinessReportDateRange(filters = {}) {
  const today = new Date(`${todayISO()}T12:00:00`);
  const iso = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const period = filters.period || 'month';
  let fromDate = monthStartISO();
  let toDate = todayISO();

  if (filters.fromDate && filters.toDate) {
    return { fromDate: filters.fromDate, toDate: filters.toDate };
  }

  if (period === 'today') {
    fromDate = todayISO();
  } else if (period === 'week') {
    const start = new Date(today);
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset);
    fromDate = iso(start);
  } else if (period === 'previous-week') {
    const start = new Date(today);
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset - 7);
    fromDate = iso(start);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    toDate = iso(end);
  } else if (period === 'previous-month') {
    fromDate = iso(new Date(today.getFullYear(), today.getMonth() - 1, 1));
    toDate = iso(new Date(today.getFullYear(), today.getMonth(), 0));
  } else if (period === 'last-3-months') {
    fromDate = iso(new Date(today.getFullYear(), today.getMonth() - 2, 1));
  } else if (period === 'year') {
    fromDate = iso(new Date(today.getFullYear(), 0, 1));
  } else if (period === 'custom') {
    fromDate = filters.fromDate || todayISO();
    toDate = filters.toDate || todayISO();
  }
  return { fromDate, toDate };
}

function renderBusinessReportMetric(label, value, note) {
  return `<div class="metric-card"><div class="label">${escapeHtml(label)}</div><p class="value">${value}</p>${note ? `<div class="trend">${escapeHtml(note)}</div>` : ''}</div>`;
}

function renderBusinessReportBarPanel(title, rows, suffix = '') {
  if (!rows.length) return `<section class="panel"><div class="panel-header"><h3>${escapeHtml(title)}</h3></div><div class="empty-state">इस अवधि में कोई डेटा उपलब्ध नहीं है।</div></section>`;
  const max = Math.max(...rows.map((row) => Number(row.value) || 0), 1);
  return `
    <section class="panel business-report-analysis-panel">
      <div class="panel-header"><h3>${escapeHtml(title)}</h3></div>
      <div class="business-report-bar-list">
        ${rows.map((row) => `
          <div class="business-report-bar-row">
            <div><strong>${escapeHtml(row.label)}</strong><b>${suffix === '₹' ? formatMoney(row.value) : suffix === 'L' ? formatLitres(row.value) : escapeHtml(String(row.value))}</b></div>
            <div class="business-report-bar-track"><span class="${escapeHtml(row.color || '')}" style="width:${((Number(row.value) || 0) / max) * 100}%"></span></div>
          </div>
        `).join('')}
      </div>
    </section>`;
}

function renderBusinessReportTrendPanel(title, rows, suffix = '') {
  if (!rows.length) return `<section class="panel"><div class="panel-header"><h3>${escapeHtml(title)}</h3></div><div class="empty-state">इस अवधि में कोई डेटा उपलब्ध नहीं है।</div></section>`;
  const grouped = rows.length > 45
    ? aggregateBusinessReportTrendRows(rows, 7)
    : rows;
  return renderBusinessReportBarPanel(title, grouped, suffix);
}

function aggregateBusinessReportTrendRows(rows, intervalDays) {
  if (!rows.length) return [];
  const grouped = [];
  for (let index = 0; index < rows.length; index += intervalDays) {
    const chunk = rows.slice(index, index + intervalDays);
    grouped.push({
      label: chunk.length === 1 ? chunk[0].label : `${chunk[0].label}–${chunk[chunk.length - 1].label}`,
      value: chunk.reduce((sum, row) => sum + Number(row.value || 0), 0),
      color: chunk[0].color
    });
  }
  return grouped;
}

function renderBusinessReportStatusPanel(report) {
  const rows = [
    { label: 'Active', value: report.activeCustomers, color: 'sales' },
    { label: 'कुछ दिन के लिए बंद', value: report.pausedCustomers, color: 'paused' },
    { label: 'Inactive / Closed', value: report.stoppedCustomers, color: 'expense' }
  ];
  return renderBusinessReportBarPanel('ग्राहक स्थिति', rows, '');
}

function renderBusinessReportExpensePanel(report) {
  const rows = (report.expenseCategories || []).slice(0, 8);
  return renderBusinessReportBarPanel('Expense Category', rows.map((item) => ({ label: item.category, value: item.amount, color: 'expense' })), '₹');
}

function renderBusinessReportTrendSection(report) {
  const rows = (report.trendRows || []).slice(-30);
  if (!rows.length) return `<section class="panel"><div class="panel-header"><h3>बिज़नेस ट्रेंड</h3></div><div class="empty-state">इस अवधि में ट्रेंड के लिए कोई रिकॉर्ड उपलब्ध नहीं है।</div></section>`;
  return `
    <section class="panel business-report-trend-panel">
      <div class="panel-header"><h3>बिक्री, भुगतान, खर्च और Net Result ट्रेंड</h3><span class="small-text">${rows.length} अवधि</span></div>
      ${renderBusinessReportBarPanel('Sales बनाम Expense प्रवृत्ति', rows.map((row) => ({ label: formatDate(row.date), value: row.sales, color: 'sales' })), '₹')}
      ${renderBusinessReportBarPanel('Net Result प्रवृत्ति', rows.map((row) => ({ label: formatDate(row.date), value: Math.max(0, row.netResult), color: row.netResult >= 0 ? 'sales' : 'expense' })), '₹')}
    </section>`;
}

function calculateEmptyBusinessReport(error = '') {
  return {
    error,
    totalCustomers: 0,
    activeCustomers: 0,
    pausedCustomers: 0,
    stoppedCustomers: 0,
    newCustomers: 0,
    totalSales: 0,
    totalReceived: 0,
    outstandingAmount: 0,
    fullyPaidCustomers: 0,
    outstandingCustomers: 0,
    collectionPercent: 0,
    totalMilk: 0,
    morningMilk: 0,
    eveningMilk: 0,
    averageMilkPerDay: 0,
    highestMilk: 0,
    highestMilkDate: '',
    totalExpenses: 0,
    paidExpenses: 0,
    remainingExpenses: 0,
    expenseCategories: [],
    expenseRatio: 0,
    netResult: 0,
    dailyRows: [],
    trendRows: [],
    insights: []
  };
}

function calculateBusinessReport(filters = {}) {
  const presetRange = getBusinessReportDateRange(filters);
  const fromDate = presetRange.fromDate;
  const toDate = presetRange.toDate;
  if (!isValidISODate(fromDate) || !isValidISODate(toDate) || fromDate > toDate) {
    return calculateEmptyBusinessReport('कृपया From Date और To Date की सही अवधि चुनें।');
  }

  const allCustomers = getBusinessReportCustomers();
  const customers = allCustomers.filter((customer) => {
    if (customer.startDate && customer.startDate > toDate) return false;
    const matchesArea = !filters.area || customer.area === filters.area;
    const matchesShift = !filters.shift || customer.shift === filters.shift || customer.shift === 'both';
    const matchesStatus = !filters.status || normalizeCustomerStatus(customer.status) === filters.status;
    const customerSearch = String(filters.customer || '').trim().toLowerCase();
    const mobile = String(customer.mobile || '').replace(/\D/g, '');
    const matchesCustomer = !customerSearch
      || customer.id === filters.customer
      || String(customer.name || '').toLowerCase().includes(customerSearch)
      || (customerSearch.replace(/\D/g, '') && mobile.includes(customerSearch.replace(/\D/g, '')));
    return matchesArea && matchesShift && matchesStatus && matchesCustomer;
  });

  const periodPayments = state.payments.filter((payment) =>
    !payment.reversed
    && payment.date >= fromDate
    && payment.date <= toDate
  );
  const regularPayments = periodPayments.filter((payment) => payment.type !== 'advance');
  const periodExpenses = state.expenses.filter((expense) =>
    !expense.cancelled && expense.date >= fromDate && expense.date <= toDate
  );

  let totalSales = 0;
  const customerPeriodSales = new Map();
  customers.forEach((customer) => {
    const ledgerRows = getCustomerLedgerRows(customer.id, fromDate, toDate)
      .filter((row) => row.status === 'delivered' && Number(row.delivered || 0) > 0);
    const customerSales = sumBy(ledgerRows, 'amount');
    customerPeriodSales.set(customer.id, customerSales);
    totalSales += customerSales;
  });
  const totalReceived = sumBy(regularPayments.filter((payment) =>
    customers.some((customer) => customer.id === payment.customerId)
  ), 'amount');
  const totalExpenses = sumBy(periodExpenses, 'amount');
  const paidExpenses = sumBy(periodExpenses.map(normalizeExpense), 'paidAmount');
  const remainingExpenses = Number((totalExpenses - paidExpenses).toFixed(2));
  const expenseRatio = totalSales > 0 ? Number(((totalExpenses / totalSales) * 100).toFixed(1)) : 0;
  const collectionPercent = totalSales > 0 ? Number(((totalReceived / totalSales) * 100).toFixed(1)) : 0;

  const activeCustomers = customers.filter((customer) => normalizeCustomerStatus(customer.status) === 'active').length;
  const pausedCustomers = customers.filter((customer) => normalizeCustomerStatus(customer.status) === 'paused').length;
  const stoppedCustomers = customers.filter((customer) => normalizeCustomerStatus(customer.status) === 'stopped').length;
  const newCustomers = customers.filter((customer) => customer.startDate >= fromDate && customer.startDate <= toDate).length;

  let fullyPaidCustomers = 0;
  let outstandingCustomers = 0;
  let outstandingAmount = 0;
  customers.forEach((customer) => {
    const customerSales = customerPeriodSales.get(customer.id) || 0;
    const customerPayments = sumBy(regularPayments.filter((payment) => payment.customerId === customer.id), 'amount');
    const customerOutstanding = Math.max(0, Number((customerSales - customerPayments).toFixed(2)));
    if (customerSales > 0 && customerOutstanding === 0) fullyPaidCustomers += 1;
    if (customerOutstanding > 0) outstandingCustomers += 1;
    outstandingAmount += customerOutstanding;
  });
  outstandingAmount = Number(outstandingAmount.toFixed(2));

  const customerIds = new Set(customers.map((customer) => customer.id));
  const milkRows = getBusinessReportServiceRecords()
    .filter((record) =>
      customerIds.has(record.customerId)
      && record.date >= fromDate
      && record.date <= toDate
      && record.status === 'delivered'
      && Number(record.litres || 0) > 0
    );
  const totalMilk = sumBy(milkRows, 'litres');
  const morningMilk = sumBy(milkRows.filter((row) => row.shift === 'morning'), 'litres');
  const eveningMilk = sumBy(milkRows.filter((row) => row.shift === 'evening'), 'litres');

  const startMs = new Date(`${fromDate}T00:00:00Z`).getTime();
  const endMs = new Date(`${toDate}T00:00:00Z`).getTime();
  const periodDays = Math.max(1, Math.floor((endMs - startMs) / 86400000) + 1);
  const milkByDate = new Map();
  milkRows.forEach((row) => milkByDate.set(row.date, (milkByDate.get(row.date) || 0) + Number(row.litres || 0)));
  let highestMilk = 0;
  let highestMilkDate = '';
  milkByDate.forEach((quantity, date) => {
    if (quantity > highestMilk) {
      highestMilk = quantity;
      highestMilkDate = date;
    }
  });

  const expenseCategories = [...new Set(periodExpenses.map((expense) => expense.category || 'अन्य'))]
    .map((category) => ({
      category,
      amount: sumBy(periodExpenses.filter((expense) => (expense.category || 'अन्य') === category), 'amount')
    }))
    .sort((a, b) => b.amount - a.amount);

  const allServiceRecords = getBusinessReportServiceRecords();
  const salesRows = allServiceRecords.filter((record) =>
    customerIds.has(record.customerId)
    && record.date >= fromDate
    && record.date <= toDate
    && record.status === 'delivered'
    && Number(record.litres || 0) > 0
  );
  const serviceRows = allServiceRecords.filter((record) =>
    customerIds.has(record.customerId) && record.date >= fromDate && record.date <= toDate
  );
  const dailyDates = [];
  const startDateValue = new Date(`${fromDate}T00:00:00Z`);
  const endDateValue = new Date(`${toDate}T00:00:00Z`);
  for (let date = new Date(startDateValue); date <= endDateValue && dailyDates.length < 366; date.setUTCDate(date.getUTCDate() + 1)) {
    dailyDates.push(date.toISOString().slice(0, 10));
  }
  const dailyRows = dailyDates.map((date) => {
    const daySalesRows = salesRows.filter((row) => row.date === date);
    const dayPayments = periodPayments.filter((payment) => payment.date === date && customerIds.has(payment.customerId));
    const dayExpenses = sumBy(periodExpenses.filter((expense) => expense.date === date), 'amount');
    const daySales = sumBy(daySalesRows, 'amount');
    return {
      date,
      milk: sumBy(daySalesRows, 'litres'),
      morningMilk: sumBy(daySalesRows.filter((row) => row.shift === 'morning'), 'litres'),
      eveningMilk: sumBy(daySalesRows.filter((row) => row.shift === 'evening'), 'litres'),
      sales: daySales,
      received: sumBy(dayPayments.filter((payment) => payment.type !== 'advance'), 'amount'),
      advance: sumBy(dayPayments.filter((payment) => payment.type === 'advance'), 'amount'),
      expenses: dayExpenses,
      netResult: Number((daySales - dayExpenses).toFixed(2))
    };
  });
  const shiftSummaries = [
    { key: 'morning', label: 'सुबह' },
    { key: 'evening', label: 'शाम' },
    { key: 'both', label: 'सुबह + शाम' }
  ].map((shift) => {
    const rows = shift.key === 'both' ? salesRows : salesRows.filter((row) => row.shift === shift.key);
    return { ...shift, customers: new Set(rows.map((row) => row.customerId)).size, milk: sumBy(rows, 'litres'), sales: sumBy(rows, 'amount'), received: 0, outstanding: 0 };
  });
  const advances = periodPayments.filter((payment) => payment.type === 'advance');
  const previousStartMs = startMs - (periodDays * 86400000);
  const previousEndMs = startMs - 86400000;
  const previousFrom = new Date(previousStartMs).toISOString().slice(0, 10);
  const previousTo = new Date(previousEndMs).toISOString().slice(0, 10);
  const previousSales = sumBy(allServiceRecords.filter((record) =>
    customerIds.has(record.customerId)
    && record.date >= previousFrom
    && record.date <= previousTo
    && record.status === 'delivered'
    && Number(record.litres || 0) > 0
  ), 'amount');
  const currentOutstanding = sumBy(customers.map((customer) => ({
    amount: Math.max(0, calculateCustomerBalance(customer.id))
  })), 'amount');

  return {
    totalCustomers: customers.length,
    activeCustomers,
    pausedCustomers,
    stoppedCustomers,
    newCustomers,
    totalSales,
    totalReceived,
    outstandingAmount,
    fullyPaidCustomers,
    outstandingCustomers,
    collectionPercent,
    totalMilk,
    morningMilk,
    eveningMilk,
    averageMilkPerDay: Number((totalMilk / periodDays).toFixed(2)),
    highestMilk,
    highestMilkDate,
    totalExpenses,
    paidExpenses,
    remainingExpenses,
    expenseCategories,
    expenseRatio,
    netResult: Number((totalSales - totalExpenses).toFixed(2)),
    totalAdvance: sumBy(advances, 'amount'),
    currentOutstanding,
    totalPotentialService: serviceRows.length,
    actualServiceCount: salesRows.length,
    customerSkipCount: serviceRows.filter((row) => row.status === 'not-taken').length,
    serviceNotGivenCount: serviceRows.filter((row) => row.status === 'missed').length,
    customerSummaries: [],
    areaSummaries: [],
    shiftSummaries,
    dailyRows,
    trendRows: dailyRows,
    previousSales,
    previousMilk: 0,
    previousExpenses: 0,
    highestSalesDay: null,
    lowestSalesDay: null,
    averageDailySales: periodDays > 0 ? Number((totalSales / periodDays).toFixed(2)) : 0,
    salesDifference: 0,
    insights: []
  };
}

function getBusinessReportCustomers() {
  const customersById = new Map();
  state.customers.forEach((customer) => customersById.set(customer.id, { ...customer }));
  [...state.deliveryRecords, ...state.entries].forEach((record) => {
    if (!record.customerId || customersById.has(record.customerId)) return;
    customersById.set(record.customerId, {
      id: record.customerId,
      name: record.customerName || record.name || record.customerId,
      mobile: record.mobile || '',
      area: record.area || '',
      shift: record.shift || 'morning',
      status: record.customerStatus || 'active',
      schedule: record.schedule || 'daily',
      startDate: record.startDate || record.date || ''
    });
  });
  return [...customersById.values()];
}

function getBusinessReportServiceRecords() {
  const records = new Map();
  state.deliveryRecords.forEach((record) => {
    if (!record.customerId || !record.date || !record.shift) return;
    const key = `${record.customerId}|${record.date}|${record.shift}`;
    const customer = getCustomerById(record.customerId);
    const delivered = Number(record.actualQuantity || 0);
    const status = record.status || (delivered > 0 ? 'delivered' : 'pending');
    records.set(key, {
      ...record, key, status,
      litres: delivered,
      amount: Number(record.amount ?? (Number(record.actualQuantity || 0) * Number(record.actualRate || 0))),
      customer: customer || {
        id: record.customerId, name: record.customerName || record.customerId,
        area: record.area || '', shift: record.shift, status: record.customerStatus || 'active'
      }
    });
  });
  state.entries.forEach((entry) => {
    if (!entry.customerId || !entry.date || !entry.shift) return;
    const key = `${entry.customerId}|${entry.date}|${entry.shift}`;
    if (records.has(key)) return;
    const customer = getCustomerById(entry.customerId);
    const litres = Number(entry.litres || 0);
    const status = entry.status || (litres > 0 ? 'delivered' : 'pending');
    records.set(key, {
      ...entry, key, status,
      litres,
      amount: Number(entry.amount ?? (litres * Number(entry.rate || 0))),
      customer: customer || { id: entry.customerId, name: entry.customerId, area: '', shift: entry.shift }
    });
  });
  return [...records.values()];
}

function renderHistoryPage() {
  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">इतिहास</h2>
          <p class="page-subtitle">सबसे हालिया घटनाएँ और कारोबार की हर गतिविधि देखें।</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>हालिया गतिविधियाँ</h3>
        </div>
        <div class="stack">
          ${state.activities.length ? state.activities.slice(0, 20).map((activity) => `
            <div class="panel" style="padding: 0.8rem; background: #f8fbff;">
              <div><strong>${activity.title}</strong></div>
              <div class="small-text">${activity.description}</div>
            </div>
          `).join('') : '<div class="empty-state">अभी कोई इतिहास उपलब्ध नहीं है।</div>'}
        </div>
      </div>
    </div>
  `;
}

function renderBackupPage() {
  return `
    <div class="page backup-page">
      <div class="page-header">
        <div>
          <h2 class="page-title">बैकअप</h2>
          <p class="page-subtitle">लोकल डेटा का सुरक्षित बैकअप एवं रिस्टोर संभालें।</p>
        </div>
      </div>

      <div class="card-grid backup-metrics">
        <div class="metric-card backup-stat backup-stat--customers">
          <div class="label">ग्राहक</div>
          <p class="value">${state.customers.length}</p>
        </div>
        <div class="metric-card backup-stat backup-stat--milk">
          <div class="label">दूध रिकॉर्ड</div>
          <p class="value">${state.entries.length}</p>
        </div>
        <div class="metric-card backup-stat backup-stat--payments">
          <div class="label">भुगतान</div>
          <p class="value">${state.payments.length}</p>
        </div>
        <div class="metric-card backup-stat backup-stat--expenses">
          <div class="label">खर्च</div>
          <p class="value">${state.expenses.length}</p>
        </div>
      </div>

      <div class="panel backup-panel">
        <div class="panel-header">
          <h3>डेटा प्रबंधन</h3>
        </div>
        <div class="backup-actions">
          <section class="backup-action-card backup-action-card--export">
            <div class="backup-action-icon" aria-hidden="true">↓</div>
            <div class="backup-action-copy">
              <h4>बैकअप डाउनलोड</h4>
              <p>अपने डेटा की सुरक्षित कॉपी अपने डिवाइस पर सेव करें।</p>
            </div>
            <button class="primary" data-action="export-data">बैकअप डाउनलोड</button>
          </section>
          <section class="backup-action-card backup-action-card--restore">
            <div class="backup-action-icon" aria-hidden="true">↑</div>
            <div class="backup-action-copy">
              <h4>फाइल से रिस्टोर</h4>
              <p>पहले से सेव की गई बैकअप फाइल चुनें।</p>
            </div>
            <label class="secondary backup-file-button" for="import-file">फाइल से रिस्टोर</label>
          </section>
        </div>
        <p class="small-text backup-note">सभी ग्राहक, दूध और डिलीवरी रिकॉर्ड, भुगतान, खर्च और सेटिंग्स लोकल डिवाइस पर संरक्षित रहते हैं।</p>
      </div>
    </div>
  `;
}

function renderSettingsPage() {
  return `
    <div class="page">
      <div class="page-header">
        <div>
          <h2 class="page-title">सेटिंग्स</h2>
          <p class="page-subtitle">व्यवसाय नाम, दर, प्रिंटिंग और फैक्ट्री सेटिंग्स को संभालें।</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3>बिज़नेस सेटिंग्स</h3>
        </div>
        <form data-form="settings" class="stack">
          <div class="form-grid">
            <div class="field"><label>व्यवसाय नाम</label><input type="text" name="companyName" value="${escapeHtml(state.settings.companyName)}" /></div>
            <div class="field"><label>डिफ़ॉल्ट दर (₹/L)</label><input type="number" step="0.5" name="defaultRate" value="${state.settings.defaultRate || 60}" /></div>
            <div class="field"><label>शहर</label><input type="text" name="city" value="${escapeHtml(state.settings.city || '')}" /></div>
            <div class="field"><label>फोन</label><input type="text" name="phone" value="${escapeHtml(state.settings.phone || '')}" /></div>
          </div>
          <div class="inline-actions"><button class="primary" type="submit">सेव करें</button></div>
        </form>
      </div>
    </div>
  `;
}

async function migrateLegacyData() {
  const migrationKey = 'dinka-legacy-data-migrated';
  if (localStorage.getItem(migrationKey) === 'true') return;

  const legacyDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(legacyDbName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('पुराना डेटा खोलने में समस्या हुई।'));
  });
  const storeNames = Array.from(legacyDb.objectStoreNames);
  if (!storeNames.length) {
    legacyDb.close();
    indexedDB.deleteDatabase(legacyDbName);
    localStorage.setItem(migrationKey, 'true');
    return;
  }

  const legacyData = await new Promise((resolve, reject) => {
    const tx = legacyDb.transaction(storeNames, 'readonly');
    const data = {};
    storeNames.forEach((storeName) => {
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => { data[storeName] = request.result || []; };
      request.onerror = () => reject(new Error('पुराना डेटा पढ़ने में समस्या हुई।'));
    });
    tx.oncomplete = () => resolve(data);
    tx.onerror = () => reject(tx.error || new Error('पुराना डेटा पढ़ने में समस्या हुई।'));
    tx.onabort = () => reject(tx.error || new Error('पुराना डेटा पढ़ने में समस्या हुई।'));
  });
  legacyDb.close();

  const targetStores = Array.from(state.db.objectStoreNames);
  const targetData = await Promise.all(targetStores.map((storeName) => readStore(storeName)));
  const targetIsEmpty = targetData.every((records) => records.length === 0);
  const hasLegacyData = Object.values(legacyData).some((records) => records.length > 0);
  if (targetIsEmpty && hasLegacyData) {
    await Promise.all(Object.entries(legacyData)
      .filter(([storeName]) => targetStores.includes(storeName))
      .map(([storeName, records]) => writeStore(storeName, records)));
  }
  localStorage.setItem(migrationKey, 'true');
}

async function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 2);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      [
        'customers',
        'milkEntries',
        'milkDeliveries',
        'payments',
        'expenses',
        'activities',
        'settings'
      ].forEach((storeName) => {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      });
    };

    request.onsuccess = () => {
      state.db = request.result;
      resolve();
    };

    request.onerror = () => {
      reject(new Error('IndexedDB खुलने में समस्या हुई।'));
    };
  });
}

async function loadDatabase() {
  const [customers, entries, deliveryRecords, payments, expenses, activities, settings] = await Promise.all([
    readStore('customers'),
    readStore('milkEntries'),
    readStore('milkDeliveries'),
    readStore('payments'),
    readStore('expenses'),
    readStore('activities'),
    readStore('settings')
  ]);

  state.customers = customers || [];
  state.entries = entries || [];
  state.deliveryRecords = deliveryRecords || [];
  state.payments = payments || [];
  state.expenses = expenses || [];
  state.activities = activities || [];
  state.settings = settings && settings[0] ? settings[0] : state.settings;

}

async function persistData() {
  if (!state.db) return;

  await Promise.all([
    writeStore('customers', state.customers),
    writeStore('milkEntries', state.entries),
    writeStore('milkDeliveries', state.deliveryRecords),
    writeStore('payments', state.payments),
    writeStore('expenses', state.expenses),
    writeStore('activities', state.activities),
    writeStore('settings', [state.settings])
  ]);
}

async function persistCustomerData() {
  if (!state.db) return;
  const recordsByStore = {
    customers: state.customers,
    milkEntries: state.entries,
    activities: state.activities,
    settings: [state.settings]
  };
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = state.db.transaction(Object.keys(recordsByStore), 'readwrite');
      Object.entries(recordsByStore).forEach(([storeName, records]) => {
        const store = tx.objectStore(storeName);
        store.clear();
        records.forEach((record) => store.put(record));
      });
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('ग्राहक डेटा सेव करते समय समस्या हुई।'));
    tx.onabort = () => reject(tx.error || new Error('ग्राहक डेटा सेव करते समय समस्या हुई।'));
  });
}

async function persistDeliveryRecords() {
  if (!state.db) return;
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = state.db.transaction(['milkDeliveries', 'activities'], 'readwrite');
      [
        ['milkDeliveries', state.deliveryRecords],
        ['activities', state.activities]
      ].forEach(([storeName, records]) => {
        const store = tx.objectStore(storeName);
        store.clear();
        records.forEach((record) => store.put(record));
      });
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('डिलीवरी सेव करते समय समस्या हुई।'));
    tx.onabort = () => reject(tx.error || new Error('डिलीवरी सेव करते समय समस्या हुई।'));
  });
}

function readStore(storeName) {
  return new Promise((resolve, reject) => {
    const tx = state.db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(new Error('डेटा पढ़ने में समस्या हुई।'));
  });
}

function writeStore(storeName, records) {
  return new Promise((resolve, reject) => {
    const tx = state.db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    (records || []).forEach((record) => store.put(record));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error('डेटा सेव करते समय समस्या हुई।'));
  });
}

function renderCustomerOptions(selectedValue = '') {
  const customers = state.customers.filter((customer) => normalizeCustomerStatus(customer.status) === 'active');
  if (!customers.length) {
    return '<option value="">कोई ग्राहक नहीं है</option>';
  }

  const activeValue = selectedValue || customers[0].id;
  return customers.map((customer) => `
    <option value="${escapeHtml(customer.id)}" ${customer.id === activeValue ? 'selected' : ''}>${escapeHtml(customer.name)} — ${escapeHtml(customer.id)}</option>
  `).join('');
}

function updateMilkFormDefaults(form, customerId) {
  const customer = getCustomerById(customerId);
  if (!customer || !form) return;
  const quantityInput = form.elements.namedItem('litres');
  const rateInput = form.elements.namedItem('rate');
  const shiftSelect = form.elements.namedItem('shift');
  if (quantityInput) quantityInput.value = customer.quantity || '';
  if (rateInput) rateInput.value = getCustomerRate(customerId);
  if (shiftSelect) {
    const shifts = customer.shift === 'both' ? ['morning', 'evening'] : [customer.shift || 'morning'];
    shiftSelect.innerHTML = shifts.map((shift) =>
      `<option value="${shift}">${translateShift(shift)}</option>`
    ).join('');
  }
  updateMilkEntryStatus(form);
}

function updateMilkEntryStatus(form) {
  if (!form) return;
  const customerId = form.elements.namedItem('customerId')?.value;
  const shift = form.elements.namedItem('shift')?.value;
  const statusSelect = form.elements.namedItem('status');
  if (!statusSelect) return;
  const existingEntry = state.entries.find((entry) =>
    entry.customerId === customerId && entry.date === todayISO() && entry.shift === shift
  );
  statusSelect.value = existingEntry ? existingEntry.status : 'pending';
}

function generateDailyEntries(date = todayISO()) {
  let changed = false;
  const existingKeys = new Set(
    state.entries
      .filter((entry) => entry.date === date)
      .map((entry) => `${entry.customerId}|${entry.date}|${entry.shift}`)
  );
  const dayIndex = new Date(`${date}T00:00:00`).getDay();

  state.customers.forEach((customer) => {
    if (normalizeCustomerStatus(customer.status) !== 'active' || !customer.startDate || customer.startDate > date) return;
    if (!(Number(customer.quantity) > 0)) return;
    if (!isScheduledForDate(customer, date, dayIndex)) return;

    const shifts = customer.shift === 'both'
      ? ['morning', 'evening']
      : [customer.shift === 'evening' ? 'evening' : 'morning'];

    shifts.forEach((shift) => {
      const key = `${customer.id}|${date}|${shift}`;
      if (existingKeys.has(key)) return;
      state.entries.unshift({
        id: createId('milk'),
        customerId: customer.id,
        date,
        shift,
        litres: Number(customer.quantity || 0),
        rate: getCustomerRate(customer.id),
        amount: Number((Number(customer.quantity || 0) * getCustomerRate(customer.id)).toFixed(2)),
        status: 'pending',
        note: '',
        createdAt: new Date().toISOString()
      });
      existingKeys.add(key);
      changed = true;
    });
  });

  return changed;
}

async function submitDeliveryRecord(form, payload) {
  const customerId = String(payload.customerId || '').trim();
  const date = String(payload.date || '').trim();
  const shift = String(payload.shift || '').trim();
  const customer = getCustomerById(customerId);
  if (!customer) {
    showToast('कृपया मौजूदा ग्राहक चुनें।');
    return;
  }
  if (!isValidISODate(date)) {
    showToast('कृपया डिलीवरी की सही तारीख चुनें।');
    return;
  }
  if (!['morning', 'evening'].includes(shift)) {
    showToast('कृपया सुबह या शाम की शिफ्ट चुनें।');
    return;
  }

  const quantityText = String(payload.actualQuantity ?? '').trim();
  const rateText = String(payload.actualRate ?? '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(quantityText) || !Number.isFinite(Number(quantityText)) || Number(quantityText) < 0) {
    showToast('मात्रा 0 या उससे अधिक मान्य संख्या होनी चाहिए।');
    return;
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(rateText) || !Number.isFinite(Number(rateText)) || Number(rateText) < 0) {
    showToast('दर 0 या उससे अधिक और अधिकतम 2 दशमलव में दर्ज करें।');
    return;
  }

  const submittedStatus = String(payload.status || 'pending');
  if (!['pending', 'delivered', 'not-taken', 'missed'].includes(submittedStatus)) {
    showToast('कृपया डिलीवरी की सही स्थिति चुनें।');
    return;
  }
  const duplicateRecords = state.deliveryRecords.filter((record) =>
    record.customerId === customerId && record.date === date && record.shift === shift
  );
  const existing = duplicateRecords[0] || null;
  const status = submittedStatus;
  const submittedQuantity = Number(quantityText);
  const actualQuantity = status === 'missed' || status === 'not-taken'
    ? 0
    : submittedQuantity;
  const actualRate = Number(rateText);
  const amount = status === 'delivered'
    ? Number((actualQuantity * actualRate).toFixed(2))
    : 0;
  const note = String(payload.note || '').trim();
  const submittedTime = String(payload.deliveryTime || '').trim();
  if (submittedTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(submittedTime)) {
    showToast('कृपया डिलीवरी का सही समय दर्ज करें।');
    return;
  }
  const deliveryTime = status === 'delivered'
    ? submittedTime || (existing && existing.status === 'delivered' && existing.deliveryTime) || currentTimeHHMM()
    : status === 'missed' ? submittedTime : '';

  const changedSavedRecord = existing && existing.status !== 'pending'
    && (existing.actualQuantity !== actualQuantity
      || existing.actualRate !== actualRate
      || existing.status !== status
      || (existing.deliveryTime || '') !== deliveryTime
      || (existing.note || '') !== note);
  if (changedSavedRecord && !confirm('यह डिलीवरी पहले से सेव है। क्या आप इसमें बदलाव करना चाहते हैं?')) return;
  if (existing && existing.status !== 'pending' && !changedSavedRecord) {
    showToast('यह डिलीवरी पहले से दर्ज है।');
    return;
  }

  const snapshot = existing || snapshotDeliveryCustomer(customer);
  const record = {
    ...snapshot,
    id: existing ? existing.id : createId('delivery'),
    customerId,
    date,
    shift,
    expectedQuantity: Number(snapshot.expectedQuantity ?? customer.quantity ?? 0),
    actualQuantity,
    expectedRate: Number(snapshot.expectedRate ?? getCustomerRate(customerId)),
    actualRate,
    amount,
    status,
    deliveryTime,
    note,
    createdAt: existing ? existing.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const previousRecords = [...state.deliveryRecords];
  const previousActivities = [...state.activities];
  state.deliveryRecords = [
    record,
    ...state.deliveryRecords.filter((item) =>
      !(item.customerId === customerId && item.date === date && item.shift === shift)
    )
  ];
  pushActivity('दूध डिलीवरी दर्ज हुई', `${record.customerName} — ${date} — ${formatCustomerQuantity(actualQuantity)}`);
  try {
    await persistDeliveryRecords();
  } catch (error) {
    state.deliveryRecords = previousRecords;
    state.activities = previousActivities;
    console.error('डिलीवरी सेव नहीं हुई:', error);
    showToast('डिलीवरी सेव नहीं हो सकी। कृपया दोबारा प्रयास करें।');
    return;
  }

  state.deliveryDate = date;
  state.selectedDeliveryCustomerId = customerId;
  state.deliveryShift = shift;
  state.deliverySearch = customer.name;
  state.deliverySearchOpen = false;
  render();
  showToast(status === 'delivered'
    ? 'दूध की डिलीवरी सफलतापूर्वक दर्ज कर दी गई है।'
    : `डिलीवरी स्थिति “${deliveryStatusLabel(status)}” सेव हो गई।`);
}

function getDeliveryRowsForDate(date) {
  const rowsByKey = new Map();
  state.deliveryRecords
    .filter((record) => record.date === date)
    .forEach((record) => {
      const key = `${record.customerId}|${record.date}|${record.shift}`;
      if (!rowsByKey.has(key)) rowsByKey.set(key, record);
    });

  const dayIndex = new Date(`${date}T00:00:00`).getDay();
  state.customers.forEach((customer) => {
    if (normalizeCustomerStatus(customer.status) !== 'active'
      || !customer.startDate
      || customer.startDate > date
      || !isScheduledForDate(customer, date, dayIndex)) return;

    deliveryShiftsForCustomer(customer).forEach((shift) => {
      const key = `${customer.id}|${date}|${shift}`;
      if (rowsByKey.has(key)) return;
      const snapshot = snapshotDeliveryCustomer(customer);
      rowsByKey.set(key, {
        ...snapshot,
        id: `scheduled:${key}`,
        date,
        shift,
        actualQuantity: null,
        actualRate: null,
        amount: null,
        status: 'pending',
        deliveryTime: '',
        note: ''
      });
    });
  });

  return [...rowsByKey.values()];
}

function getDeliveryCustomerMatches(search) {
  const term = String(search || '').trim().toLowerCase();
  if (!term) return [];
  const digits = term.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  return state.customers.filter((customer) => {
    const text = [customer.name, customer.id, customer.area, customer.mobile]
      .join(' ')
      .toLowerCase();
    const mobileDigits = String(customer.mobile || '').replace(/\D/g, '');
    return text.includes(term) || (digits.length >= 3 && mobileDigits.includes(digits));
  });
}

function getDeliveryRecordById(id) {
  return state.deliveryRecords.find((record) => record.id === id) || null;
}

function findDeliveryRecord(customerId, date, shift) {
  return state.deliveryRecords.find((record) =>
    record.customerId === customerId && record.date === date && record.shift === shift
  ) || null;
}

function deliveryShiftsForCustomer(customer) {
  if (customer.shift === 'both') return ['morning', 'evening'];
  return [customer.shift === 'evening' ? 'evening' : 'morning'];
}

function snapshotDeliveryCustomer(customer) {
  return {
    customerId: customer.id,
    customerName: customer.name || '',
    mobile: customer.mobile || '',
    area: customer.area || '',
    address: customer.address || '',
    expectedQuantity: Number(customer.quantity || 0),
    expectedRate: getDeliveryDefaultRate(customer),
    shift: customer.shift === 'evening' ? 'evening' : customer.shift === 'both' ? 'both' : 'morning',
    schedule: customer.schedule || 'daily',
    deliveryDays: Array.isArray(customer.deliveryDays) ? [...customer.deliveryDays] : [],
    customerStatus: normalizeCustomerStatus(customer.status)
  };
}

function formatDeliverySchedule(schedule, deliveryDays = []) {
  if (schedule !== 'custom') return translateSchedule(schedule);
  const dayNames = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
  const days = Array.isArray(deliveryDays) ? deliveryDays.map((day) => dayNames[day]).filter(Boolean) : [];
  return days.length ? days.join(' · ') : 'कस्टम दिन';
}

function getDeliveryDefaultRate(customer) {
  const customerRate = Number(customer.rate);
  return customer.rate !== undefined && customer.rate !== null && String(customer.rate).trim() !== ''
    && Number.isFinite(customerRate)
    ? customerRate
    : Number(state.settings.defaultRate || 60);
}

function getDeliveryDifferenceText(expected, actual) {
  const quantity = Number(actual);
  if (!Number.isFinite(quantity)) return 'मात्रा दर्ज करें';
  const difference = quantity - Number(expected || 0);
  if (Math.abs(difference) < 1e-10) return 'सही मात्रा';
  const decimalPlaces = Math.max(
    (String(expected || 0).split('.')[1] || '').length,
    (String(actual || 0).split('.')[1] || '').length
  );
  const differenceText = Math.abs(difference).toFixed(Math.min(10, decimalPlaces + 2)).replace(/\.?0+$/, '');
  return `${differenceText} L ${difference < 0 ? 'कम' : 'अधिक'}`;
}

function deliveryStatusLabel(status) {
  const labels = {
    pending: '🟡 बाकी है',
    delivered: '🟢 डिलीवरी हो गई',
    'not-taken': '⚪ नहीं लिया',
    missed: '🔴 डिलीवरी छूटी'
  };
  return labels[status] || '—';
}

function deliveryStatusClass(status) {
  const classes = {
    pending: 'delivery-status-pending',
    delivered: 'delivery-status-delivered',
    'not-taken': 'delivery-status-not-taken',
    missed: 'delivery-status-missed'
  };
  return classes[status] || '';
}

function isValidISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function currentTimeHHMM() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function updateDeliveryPreview(form) {
  if (!form) return;
  const quantityInput = form.elements.namedItem('actualQuantity');
  const rateInput = form.elements.namedItem('actualRate');
  const expected = Number(form.querySelector('[data-delivery-difference]')?.dataset.expectedQuantity || 0);
  const quantity = Number(quantityInput && quantityInput.value);
  const rate = Number(rateInput && rateInput.value);
  const difference = form.querySelector('[data-delivery-difference]');
  const amount = form.querySelector('[data-delivery-amount]');
  if (difference && quantityInput) difference.textContent = getDeliveryDifferenceText(expected, quantityInput.value);
  if (amount) amount.textContent = Number.isFinite(quantity * rate) ? formatMoney(Number((quantity * rate).toFixed(2))) : '—';
}

function isScheduledForDate(customer, date, dayIndex) {
  if (customer.schedule === 'alternate') {
    return dateDifferenceInDays(customer.startDate, date) % 2 === 0;
  }
  if (customer.schedule === 'custom') {
    return Array.isArray(customer.deliveryDays) && customer.deliveryDays.includes(dayIndex);
  }
  return true;
}

function dateDifferenceInDays(startDate, endDate) {
  const parseDate = (value) => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.floor((parseDate(endDate) - parseDate(startDate)) / 86400000);
}

function getFilteredDeliveryEntries(rows = getDeliveryRowsForDate(state.deliveryDate || todayISO())) {
  const filters = state.deliveryFilters;
  const term = String(filters.customer || '').trim().toLowerCase();
  const digits = term.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  return rows
    .filter((entry) => {
      const searchText = [entry.customerName, entry.customerId, entry.mobile, entry.area]
        .join(' ')
        .toLowerCase();
      const mobileDigits = String(entry.mobile || '').replace(/\D/g, '');
      return (!term || searchText.includes(term) || (digits.length >= 3 && mobileDigits.includes(digits)))
        && (!filters.shift || entry.shift === filters.shift)
        && (!filters.status || entry.status === filters.status)
        && (!filters.area || entry.area === filters.area)
        && (!filters.customerStatus || normalizeCustomerStatus(entry.customerStatus) === filters.customerStatus)
        && (!filters.schedule || (entry.schedule || 'daily') === filters.schedule);
    })
    .sort((a, b) => {
      const statusOrder = (entry) => ({
        pending: 0,
        'not-taken': 1,
        missed: 2,
        delivered: 3
      }[entry.status] ?? 4);
      return statusOrder(a) - statusOrder(b)
        || String(a.shift).localeCompare(String(b.shift))
        || String(a.customerName || '').localeCompare(String(b.customerName || ''));
    });
}

async function setDeliveryStatus(entryId, status) {
  const entryIndex = state.entries.findIndex((entry) => entry.id === entryId);
  if (entryIndex < 0) {
    showToast('डिलीवरी रिकॉर्ड नहीं मिला।');
    return;
  }
  state.entries[entryIndex] = { ...state.entries[entryIndex], status };
  pushActivity('डिलीवरी स्थिति अपडेट हुई', `${getCustomerName(state.entries[entryIndex].customerId)} — ${translateShift(state.entries[entryIndex].shift)} — ${translateStatus(status)}`);
  await persistCustomerData();
  render();
}

function nextCustomerId() {
  const usedIds = new Set(state.customers.map((customer) => customer.id));
  const savedSequence = Number(state.settings.customerSequence || 0);
  const usedNumbers = state.customers
    .map((customer) => /^DINKA-C(\d+)$/.exec(String(customer.id)))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  const sequenceNumbers = usedNumbers.filter(Number.isSafeInteger);
  const persistedSequence = Number.isSafeInteger(savedSequence) && savedSequence >= 0 ? savedSequence : 0;
  let nextNumber = Math.max(persistedSequence, 0, ...sequenceNumbers) + 1;
  let candidate = `DINKA-C${String(nextNumber).padStart(3, '0')}`;
  while (usedIds.has(candidate)) {
    nextNumber += 1;
    candidate = `DINKA-C${String(nextNumber).padStart(3, '0')}`;
  }
  return candidate;
}

function validateCustomerPayload(customer) {
  if (!customer.name) return 'कृपया ग्राहक का नाम दर्ज करें।';
  if (!customer.mobile) return 'कृपया मोबाइल नंबर दर्ज करें।';
  const mobile = String(customer.mobile).replace(/[\s()-]/g, '');
  if (!/^(?:\+?91)?[6-9]\d{9}$/.test(mobile)) {
    return 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।';
  }
  if (!customer.area) return 'कृपया ग्राहक का क्षेत्र दर्ज करें।';
  if (!Number.isFinite(customer.quantity) || customer.quantity <= 0) {
    return 'दूध की मात्रा 0 से अधिक कोई मान्य संख्या होनी चाहिए।';
  }
  const rate = String(customer.rate ?? '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(rate) || !Number.isFinite(Number(rate))) {
    return 'दर 0 या अधिक और अधिकतम 2 दशमलव स्थानों में दर्ज करें।';
  }
  const dateParts = String(customer.startDate || '').split('-').map(Number);
  const validDate = dateParts.length === 3
    && dateParts[0] > 0
    && dateParts[1] >= 1 && dateParts[1] <= 12
    && dateParts[2] >= 1
    && dateParts[2] <= new Date(dateParts[0], dateParts[1], 0).getDate();
  if (!validDate) {
    return 'कृपया ग्राहक की शुरुआत की सही तारीख चुनें।';
  }
  return '';
}

function normalizeCustomerStatus(status) {
  if (status === 'paused') return 'paused';
  if (status === 'stopped' || status === 'inactive') return 'stopped';
  return 'active';
}

function getCustomerChanges(previousCustomer, nextCustomer) {
  const fields = ['name', 'mobile', 'area', 'address', 'startDate', 'quantity', 'rate', 'shift', 'schedule', 'deliveryDays', 'status', 'notes'];
  return fields
    .filter((field) => field !== 'deliveryDays' || previousCustomer.schedule === 'custom' || nextCustomer.schedule === 'custom')
    .filter((field) => {
      const previous = previousCustomer[field];
      const next = nextCustomer[field];
      if (field === 'quantity' || field === 'rate') return Number(previous || 0) !== Number(next || 0);
      if (field === 'status') return normalizeCustomerStatus(previous) !== normalizeCustomerStatus(next);
      if (field === 'schedule') return (previous || 'daily') !== (next || 'daily');
      if (field === 'shift') return (previous || 'morning') !== (next || 'morning');
      if (field === 'deliveryDays') return JSON.stringify(previous || []) !== JSON.stringify(next || []);
      return String(previous ?? '') !== String(next ?? '');
    })
    .map((field) => ({
      field,
      from: field === 'status' ? normalizeCustomerStatus(previousCustomer[field]) : previousCustomer[field] ?? '',
      to: field === 'status' ? normalizeCustomerStatus(nextCustomer[field]) : nextCustomer[field] ?? ''
    }));
}

async function updateCustomerStatus(customerId, status) {
  const index = state.customers.findIndex((customer) => customer.id === customerId);
  if (index < 0) {
    showToast('ग्राहक नहीं मिला।');
    return;
  }
  const normalizedStatus = normalizeCustomerStatus(status);
  const previous = state.customers[index];
  if (normalizeCustomerStatus(previous.status) === normalizedStatus) return;
  const now = new Date().toISOString();
  const previousEntries = [...state.entries];
  const previousActivities = [...state.activities];
  const updated = { ...previous, status: normalizedStatus, updatedAt: now };
  updated.changeHistory = [{
    id: createId('change'),
    changedAt: now,
    changes: [{ field: 'status', from: normalizeCustomerStatus(previous.status), to: normalizedStatus }]
  }, ...(previous.changeHistory || [])];
  state.customers[index] = updated;
  pushActivity('ग्राहक स्थिति अपडेट हुई', `${updated.name} — ${customerStatusLabel(normalizedStatus)}`);
  try {
    if (normalizedStatus === 'active') generateDailyEntries();
    await persistData();
    showToast('ग्राहक की स्थिति अपडेट हो गई।');
  } catch (error) {
    state.customers[index] = previous;
    state.entries = previousEntries;
    state.activities = previousActivities;
    console.error('ग्राहक स्थिति सेव नहीं हुई:', error);
    showToast('स्थिति सेव नहीं हो सकी। कृपया दोबारा प्रयास करें।');
  }
}

function getFilteredCustomers() {
  const filters = state.customerFilters;
  const terms = [filters.search].filter(Boolean);
  return [...state.customers].filter((customer) => {
    const status = normalizeCustomerStatus(customer.status);
    const searchText = [customer.name, customer.id, customer.area]
      .join(' ')
      .toLowerCase();
    const mobileDigits = String(customer.mobile || '').replace(/\D/g, '');
    const matchesSearch = terms.every((term) => {
      const searchDigits = term.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
      return searchText.includes(term)
        || (searchDigits.length >= 3 && mobileDigits.includes(searchDigits));
    });
    return matchesSearch
      && (!filters.area || customer.area === filters.area)
      && (!filters.shift || customer.shift === filters.shift)
      && (!filters.status || status === filters.status)
      && (!filters.schedule || (customer.schedule || 'daily') === filters.schedule);
  });
}

function filterEntriesByCustomerAndRange(customerId) {
  const customer = getCustomerById(customerId);
  if (!customer) return [];

  const start = document.getElementById('billing-start')?.value || monthStartISO();
  const end = document.getElementById('billing-end')?.value || todayISO();

  return state.entries.filter((entry) => {
    if (entry.customerId !== customerId) return false;
    return entry.date >= start && entry.date <= end;
  }).sort((a, b) => new Date(a.date) - new Date(b.date));
}

async function exportData() {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    company: state.settings,
    customers: state.customers,
    entries: state.entries,
    deliveryRecords: state.deliveryRecords,
    payments: state.payments,
    expenses: state.expenses,
    activities: state.activities
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `dinka-backup-${todayISO()}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  showToast('बैकअप तैयार हो गया।');
}

function validateBackupPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return 'अमान्य बैकअप फाइल।';
  }
  if (payload.version !== undefined && (payload.version !== 1 && payload.version !== 2)) {
    return 'इस बैकअप फाइल का संस्करण समर्थित नहीं है।';
  }

  const arrayFields = ['customers', 'entries', 'deliveryRecords', 'payments', 'expenses', 'activities'];
  for (const field of arrayFields) {
    if (payload[field] !== undefined && !Array.isArray(payload[field])) {
      return `बैकअप में ${field} डेटा सही नहीं है।`;
    }
  }
  for (const field of arrayFields) {
    if (!Array.isArray(payload[field])) continue;
    if (payload[field].some((record) => !record || typeof record !== 'object' || Array.isArray(record))) {
      return 'बैकअप में अमान्य रिकॉर्ड मिला।';
    }
  }

  const settings = payload.settings || payload.company;
  if (settings !== undefined && (!settings || typeof settings !== 'object' || Array.isArray(settings))) {
    return 'बैकअप में सेटिंग्स डेटा सही नहीं है।';
  }
  return '';
}

function pushActivity(title, description) {
  state.activities.unshift({
    id: createId('act'),
    title,
    description,
    createdAt: new Date().toISOString()
  });
}

function getCustomerName(customerId) {
  const customer = getCustomerById(customerId);
  return customer ? customer.name : '—';
}

function getCustomerById(customerId) {
  return state.customers.find((customer) => customer.id === customerId) || null;
}

function getEntriesForDate(date) {
  return state.entries.filter((entry) => entry.date === date);
}

function getCustomerRate(customerId) {
  const customer = getCustomerById(customerId);
  return customer ? Number(customer.rate || state.settings.defaultRate) : Number(state.settings.defaultRate || 60);
}

function calculateCustomerBalance(customerId) {
  const totals = getCustomerLedgerTotals(customerId);
  return totals.outstanding;
}

function getDueCustomers() {
  return state.customers
    .map((customer) => {
      const customerEntries = state.entries.filter((entry) => entry.customerId === customer.id);
      const totalMilk = sumBy(customerEntries, 'amount');
      const totalPayments = sumBy(state.payments.filter((payment) => payment.customerId === customer.id), 'amount');
      const balance = Number((totalMilk - totalPayments).toFixed(2));
      return {
        customer,
        entries: customerEntries,
        totalMilk,
        totalPayments,
        balance
      };
    })
    .filter((item) => item.balance > 0);
}

function sumBy(items, key) {
  return Number((items || []).reduce((total, item) => total + Number(item[key] || 0), 0).toFixed(2));
}

function formatMoney(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function formatRate(value) {
  const rate = Number(value);
  if (!Number.isFinite(rate)) return '—';
  return `₹${rate.toFixed(2).replace(/\.?0+$/, '')}`;
}

function formatCustomerQuantity(value) {
  const quantity = Number(value);
  if (!Number.isFinite(quantity)) return '—';
  return `${quantity.toFixed(2).replace(/\.?0+$/, '')} L`;
}

function formatLitres(value) {
  return Number(value || 0).toFixed(1) + ' L';
}

function formatDate(value) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function monthStartISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function translateStatus(status) {
  const map = {
    pending: 'पेंडिंग',
    delivered: 'डिलीवर',
    missed: 'छूटा',
    paused: 'रोक',
    active: 'सक्रिय',
    inactive: 'सेवा बंद',
    paused: 'कुछ समय के लिए रुका',
    stopped: 'सेवा बंद'
  };
  return map[status] || '—';
}

function customerShiftLabel(customer) {
  if (!customer) return '—';
  if (customer.shift === 'both') return 'सुबह और शाम';
  if (customer.shift === 'evening') return 'शाम';
  return 'सुबह';
}

function translateShift(shift) {
  const map = { morning: 'सुबह', evening: 'शाम', both: 'दोनों' };
  return map[shift] || '—';
}

function translateSchedule(schedule) {
  const map = { daily: 'रोज़', alternate: 'एक दिन छोड़कर', custom: 'कस्टम दिन' };
  return map[schedule] || 'रोज़';
}

function customerStatusLabel(status) {
  const normalized = normalizeCustomerStatus(status);
  const labels = { active: '🟢 चालू', paused: '🟡 कुछ समय के लिए रुका', stopped: '🔴 सेवा बंद' };
  return labels[normalized];
}

function statusBadgeClass(status) {
  const normalized = normalizeCustomerStatus(status);
  return normalized === 'active' ? 'success' : normalized === 'paused' ? 'warning' : 'neutral';
}

function customerFieldLabel(field) {
  const labels = {
    name: 'नाम',
    mobile: 'मोबाइल',
    area: 'क्षेत्र',
    address: 'पता',
    startDate: 'शुरुआत की तारीख',
    quantity: 'दूध की मात्रा',
    rate: 'दर',
    shift: 'शिफ्ट',
    schedule: 'डिलीवरी शेड्यूल',
    deliveryDays: 'कस्टम डिलीवरी दिन',
    status: 'ग्राहक स्थिति',
    notes: 'नोट्स'
  };
  return labels[field] || field;
}

function formatHistoryValue(field, value) {
  if (field === 'quantity') return formatCustomerQuantity(value);
  if (field === 'rate') return `${formatRate(value)}/L`;
  if (field === 'shift') return translateShift(value);
  if (field === 'schedule') return translateSchedule(value);
  if (field === 'status') return customerStatusLabel(value);
  if (field === 'startDate') return value ? formatDate(value) : '—';
  if (field === 'deliveryDays') {
    const names = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
    return Array.isArray(value) ? value.map((day) => names[day]).filter(Boolean).join(', ') || 'कोई दिन नहीं' : 'कोई दिन नहीं';
  }
  return String(value || '—');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timeoutId);
  showToast.timeoutId = setTimeout(() => toast.classList.remove('show'), 2500);
}

window.addEventListener('DOMContentLoaded', () => {
  const billingCustomerSelect = document.getElementById('billing-customer-select');
  if (billingCustomerSelect) {
    billingCustomerSelect.addEventListener('change', (event) => {
      state.selectedBillingCustomer = event.target.value;
      render();
    });
  }

  const ledgerCustomerSelect = document.getElementById('ledger-customer-select');
  if (ledgerCustomerSelect) {
    ledgerCustomerSelect.addEventListener('change', (event) => {
      state.selectedCustomerId = event.target.value;
      render();
    });
  }

  const generateBillButton = document.getElementById('generate-bill-btn');
  if (generateBillButton) {
    generateBillButton.addEventListener('click', () => {
      const customerSelect = document.getElementById('billing-customer-select');
      state.selectedBillingCustomer = customerSelect ? customerSelect.value : '';
      render();
    });
  }

  const printBillButton = document.getElementById('print-bill-btn');
  if (printBillButton) {
    printBillButton.addEventListener('click', () => {
      window.print();
    });
  }
});

function getCustomerTotalLitres(customerId, specificDate = null) {
  let rows = state.entries.filter((entry) => entry.customerId === customerId);
  if (specificDate) {
    rows = rows.filter((entry) => entry.date === specificDate);
  }
  return sumBy(rows, 'litres');
}
