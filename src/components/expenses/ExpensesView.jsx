import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import CustomDatePicker from '../common/CustomDatePicker';
import {
  Wallet,
  Plus,
  Search,
  IndianRupee,
  Banknote,
  Smartphone,
  Landmark,
  FileSpreadsheet,
  Pencil,
  Trash2,
  X,
  Receipt
} from 'lucide-react';

const EXPENSE_CATEGORIES = [
  'Kitchen & F&B',
  'Housekeeping & Laundry',
  'Utilities & Internet',
  'Maintenance & Repairs',
  'Staff & Salaries',
  'Marketing & OTA',
  'Stationery & Office',
  'Other'
];

const PAYMENT_TYPES = [
  { id: 'Cash', label: 'Cash', refLabel: 'Receipt / Voucher No. (Optional)', refPlaceholder: 'e.g. VCH-101', refRequired: false },
  { id: 'UPI', label: 'UPI', refLabel: 'UPI Transaction / UTR Ref *', refPlaceholder: 'e.g. 412893012938', refRequired: true },
  { id: 'Cheque', label: 'Cheque', refLabel: 'Cheque Number *', refPlaceholder: 'e.g. CHQ-482910', refRequired: true },
  { id: 'Card', label: 'Card', refLabel: 'Card Slip / Auth Ref *', refPlaceholder: 'e.g. AUTH-9931', refRequired: true },
  { id: 'Bank Transfer', label: 'Bank Transfer', refLabel: 'NEFT / IMPS / RTGS Ref *', refPlaceholder: 'e.g. NEFT-882910', refRequired: true }
];

function formatDisplayDate(val) {
  if (!val) return '—';
  const clean = String(val).trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  }
  return clean;
}

function getPaymentBadgeStyle(type) {
  switch (type) {
    case 'Cash':
      return { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' };
    case 'UPI':
      return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' };
    case 'Cheque':
      return { bg: '#fffbeb', color: '#b45309', border: '#fde68a' };
    case 'Card':
      return { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' };
    case 'Bank Transfer':
      return { bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd' };
    default:
      return { bg: '#f8fafc', color: '#475569', border: '#cbd5e1' };
  }
}

const controlStyle = {
  height: '38px',
  padding: '0 0.75rem',
  borderRadius: '9px',
  border: '1px solid #e2e8f0',
  backgroundColor: '#ffffff',
  fontSize: '0.82rem',
  color: '#334155',
  outline: 'none',
  boxSizing: 'border-box'
};

export default function ExpensesView({
  property = {},
  expenses = [],
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  showToast
}) {
  const defaultDate = property?.businessDate || new Date().toISOString().slice(0, 10);

  const [searchQuery, setSearchQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Add / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [isManualCategory, setIsManualCategory] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    title: '',
    category: 'Kitchen & F&B',
    vendor: '',
    amount: '',
    date: defaultDate,
    paymentType: 'Cash',
    referenceNumber: '',
    notes: ''
  });

  // Delete confirmation modal state
  const [pendingDelete, setPendingDelete] = useState(null);

  const selectedPaymentMeta = useMemo(
    () => PAYMENT_TYPES.find((p) => p.id === form.paymentType) || PAYMENT_TYPES[0],
    [form.paymentType]
  );

  const allCategoryOptions = useMemo(() => {
    const set = new Set(EXPENSE_CATEGORIES);
    (expenses || []).forEach((item) => {
      if (item?.category && String(item.category).trim()) {
        set.add(String(item.category).trim());
      }
    });
    return Array.from(set);
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (expenses || [])
      .filter((item) => {
        if (!item) return false;
        if (paymentFilter !== 'ALL' && item.paymentType !== paymentFilter) return false;
        if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
        if (dateFrom && String(item.date || '') < dateFrom) return false;
        if (dateTo && String(item.date || '') > dateTo) return false;
        if (!q) return true;
        return (
          String(item.title || '').toLowerCase().includes(q) ||
          String(item.vendor || '').toLowerCase().includes(q) ||
          String(item.referenceNumber || '').toLowerCase().includes(q) ||
          String(item.category || '').toLowerCase().includes(q) ||
          String(item.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      });
  }, [expenses, searchQuery, paymentFilter, categoryFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    let total = 0;
    let cash = 0;
    let digital = 0;
    let cheque = 0;

    filteredExpenses.forEach((item) => {
      const amt = Number(item.amount) || 0;
      total += amt;
      if (item.paymentType === 'Cash') cash += amt;
      else if (item.paymentType === 'Cheque') cheque += amt;
      else digital += amt;
    });

    return { total, cash, digital, cheque, count: filteredExpenses.length };
  }, [filteredExpenses]);

  const openAddModal = () => {
    setEditingExpense(null);
    setIsManualCategory(false);
    setFormError('');
    setForm({
      title: '',
      category: 'Kitchen & F&B',
      vendor: '',
      amount: '',
      date: defaultDate,
      paymentType: 'Cash',
      referenceNumber: '',
      notes: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (exp) => {
    const expCat = exp.category || 'Other';
    setEditingExpense(exp);
    setIsManualCategory(Boolean(expCat && !EXPENSE_CATEGORIES.includes(expCat)));
    setFormError('');
    setForm({
      title: exp.title || '',
      category: expCat,
      vendor: exp.vendor || '',
      amount: exp.amount !== undefined ? String(exp.amount) : '',
      date: exp.date || defaultDate,
      paymentType: exp.paymentType || 'Cash',
      referenceNumber: exp.referenceNumber || '',
      notes: exp.notes || ''
    });
    setIsModalOpen(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    setFormError('');
    const cleanTitle = form.title.trim();
    const cleanCategory = form.category.trim();
    const amountNum = Number(form.amount);

    if (!cleanTitle) {
      setFormError('Please enter an expense title / description.');
      return;
    }
    if (!cleanCategory) {
      setFormError('Please enter a category name.');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFormError('Please enter a valid amount greater than 0.');
      return;
    }
    if (selectedPaymentMeta.refRequired && !form.referenceNumber.trim()) {
      setFormError(`Reference number is required for ${form.paymentType} payments.`);
      return;
    }

    const payload = {
      title: cleanTitle,
      category: cleanCategory,
      vendor: form.vendor.trim(),
      amount: amountNum,
      date: form.date || defaultDate,
      paymentType: form.paymentType,
      referenceNumber: form.referenceNumber.trim(),
      notes: form.notes.trim()
    };

    if (editingExpense) {
      onUpdateExpense?.(editingExpense.id, payload);
      showToast?.(`✅ Expense "${cleanTitle}" updated.`);
    } else {
      onAddExpense?.(payload);
      showToast?.(`✅ Expense "${cleanTitle}" (₹${amountNum.toLocaleString('en-IN')}) recorded.`);
    }
    setIsModalOpen(false);
  };

  const handleExportExcel = () => {
    if (filteredExpenses.length === 0) {
      showToast?.('⚠️ No expenses to export.');
      return;
    }
    const rows = filteredExpenses.map((item, idx) => ({
      'S.No': idx + 1,
      Date: item.date ? formatDisplayDate(item.date) : '',
      'Expense Title': item.title || '',
      Category: item.category || '',
      'Vendor / Payee': item.vendor || '',
      'Payment Type': item.paymentType || '',
      'Reference / Cheque / UTR No.': item.referenceNumber || '',
      'Amount (INR)': Number(item.amount) || 0,
      'Recorded By': item.recordedBy || '',
      Notes: item.notes || ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hotel Expenses');
    const propSlug = String(property?.name || 'hotel')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    XLSX.writeFile(wb, `${propSlug}_expenses_${defaultDate}.xlsx`);
    showToast?.(`📊 Exported ${filteredExpenses.length} expenses to Excel.`);
  };

  const kpiCards = [
    {
      label: 'Total Expenses',
      value: `₹${stats.total.toLocaleString('en-IN')}`,
      sub: `${stats.count} ${stats.count === 1 ? 'entry' : 'entries'}`,
      color: '#0f172a',
      iconBg: '#f1f5f9',
      iconColor: '#334155',
      icon: Wallet
    },
    {
      label: 'Cash',
      value: `₹${stats.cash.toLocaleString('en-IN')}`,
      sub: 'Counter & petty cash',
      color: '#047857',
      iconBg: '#ecfdf5',
      iconColor: '#059669',
      icon: Banknote
    },
    {
      label: 'UPI / Card / Bank',
      value: `₹${stats.digital.toLocaleString('en-IN')}`,
      sub: 'Digital & bank transfers',
      color: '#1d4ed8',
      iconBg: '#eff6ff',
      iconColor: '#2563eb',
      icon: Smartphone
    },
    {
      label: 'Cheque',
      value: `₹${stats.cheque.toLocaleString('en-IN')}`,
      sub: 'Issued cheques',
      color: '#b45309',
      iconBg: '#fffbeb',
      iconColor: '#d97706',
      icon: Landmark
    }
  ];

  const hasActiveFilters =
    Boolean(searchQuery) || paymentFilter !== 'ALL' || categoryFilter !== 'ALL' || Boolean(dateFrom) || Boolean(dateTo);

  return (
    <div
      style={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '0.9rem 1.1rem',
        boxSizing: 'border-box'
      }}
    >
      {/* Top KPI Summary */}
      <div
        style={{
          width: '100%',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.85rem'
        }}
      >
        {kpiCards.map((card) => {
          const IconComp = card.icon;
          return (
            <div
              key={card.label}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '0.95rem 1.15rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}
            >
              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 600, color: '#64748b' }}>{card.label}</div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 800,
                    letterSpacing: '-0.025em',
                    fontVariantNumeric: 'tabular-nums',
                    color: card.color,
                    marginTop: '4px',
                    lineHeight: 1.15
                  }}
                >
                  {card.value}
                </div>
                <div style={{ fontSize: '0.71rem', fontWeight: 500, color: '#94a3b8', marginTop: '3px' }}>
                  {card.sub}
                </div>
              </div>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  backgroundColor: card.iconBg,
                  color: card.iconColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <IconComp size={18} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Single-Row Filter & Action Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.65rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: '1 1 540px' }}>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '290px' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '11px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8'
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, vendor, ref no..."
              style={{
                ...controlStyle,
                width: '100%',
                paddingLeft: '2.1rem',
                paddingRight: searchQuery ? '1.9rem' : '0.75rem'
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '7px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#64748b',
                  width: '20px',
                  height: '20px',
                  borderRadius: '999px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={11} />
              </button>
            )}
          </div>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            style={{ ...controlStyle, fontWeight: 500 }}
          >
            <option value="ALL">All Payments</option>
            {PAYMENT_TYPES.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.label}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ ...controlStyle, fontWeight: 500 }}
          >
            <option value="ALL">All Categories</option>
            {allCategoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div style={{ width: '140px' }}>
            <CustomDatePicker
              value={dateFrom}
              placeholder="From date"
              onChange={(val) => setDateFrom(val)}
              style={{ height: '38px' }}
            />
          </div>
          <span style={{ color: '#94a3b8', fontSize: '0.76rem' }}>–</span>
          <div style={{ width: '140px' }}>
            <CustomDatePicker
              value={dateTo}
              placeholder="To date"
              onChange={(val) => setDateTo(val)}
              style={{ height: '38px' }}
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPaymentFilter('ALL');
                setCategoryFilter('ALL');
                setDateFrom('');
                setDateTo('');
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#2563eb',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '0 0.25rem'
              }}
            >
              Reset
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={handleExportExcel}
            style={{
              ...controlStyle,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0 0.85rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <FileSpreadsheet size={14} color="#059669" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            style={{
              height: '38px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0 1rem',
              borderRadius: '9px',
              border: '1px solid #2563eb',
              backgroundColor: '#2563eb',
              color: '#ffffff',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <Plus size={15} />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {/* Clean Expenses Table Card */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '14px',
          overflow: 'hidden'
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
            <thead>
              <tr
                style={{
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  textAlign: 'left',
                  color: '#64748b'
                }}
              >
                <th style={{ padding: '0.8rem 1.1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date</th>
                <th style={{ padding: '0.8rem 1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expense</th>
                <th style={{ padding: '0.8rem 1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Category</th>
                <th style={{ padding: '0.8rem 1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Payment</th>
                <th style={{ padding: '0.8rem 1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Reference No.</th>
                <th style={{ padding: '0.8rem 1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '0.8rem 1.1rem', fontSize: '0.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '3.25rem 1.25rem', textAlign: 'center', color: '#64748b' }}>
                    <div
                      style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '12px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 0.75rem',
                        color: '#94a3b8'
                      }}
                    >
                      <Receipt size={20} />
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: '#1e293b', marginBottom: '0.25rem' }}>
                      {hasActiveFilters ? 'No matching expenses' : 'No expenses recorded yet'}
                    </div>
                    <div style={{ fontSize: '0.79rem', color: '#64748b', marginBottom: '1rem' }}>
                      {hasActiveFilters
                        ? 'Try clearing your search or filters.'
                        : 'Log hotel expenses with amount, payment type, and cheque / UPI / cash reference.'}
                    </div>
                    {!hasActiveFilters && (
                      <button
                        type="button"
                        onClick={openAddModal}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '0.48rem 0.95rem',
                          borderRadius: '8px',
                          border: '1px solid #2563eb',
                          backgroundColor: '#2563eb',
                          color: '#ffffff',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        <Plus size={14} />
                        <span>Add First Expense</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((item) => {
                  const badge = getPaymentBadgeStyle(item.paymentType);
                  return (
                    <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.9rem 1.1rem', whiteSpace: 'nowrap', color: '#475569', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                        {formatDisplayDate(item.date)}
                      </td>
                      <td style={{ padding: '0.9rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.title}</div>
                        {(item.vendor || item.notes) && (
                          <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                            {item.vendor || ''}
                            {item.vendor && item.notes ? ' · ' : ''}
                            {item.notes || ''}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.9rem 1rem', whiteSpace: 'nowrap', color: '#475569', fontSize: '0.8rem' }}>
                        {item.category || 'Other'}
                      </td>
                      <td style={{ padding: '0.9rem 1rem', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '2px 9px',
                            borderRadius: '999px',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            backgroundColor: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`
                          }}
                        >
                          {item.paymentType}
                        </span>
                      </td>
                      <td style={{ padding: '0.9rem 1rem', whiteSpace: 'nowrap' }}>
                        {item.referenceNumber ? (
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '0.79rem',
                              fontWeight: 600,
                              color: '#334155',
                              backgroundColor: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              padding: '2px 7px',
                              borderRadius: '6px'
                            }}
                          >
                            {item.referenceNumber}
                          </span>
                        ) : (
                          <span style={{ color: '#cbd5e1' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '0.9rem 1rem', whiteSpace: 'nowrap', textAlign: 'right', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                        ₹{Number(item.amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '0.9rem 1.1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '4px' }}>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit Expense"
                            style={{
                              width: '30px',
                              height: '30px',
                              borderRadius: '7px',
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#ffffff',
                              color: '#475569',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(item)}
                            title="Delete Expense"
                            style={{
                              width: '30px',
                              height: '30px',
                              borderRadius: '7px',
                              border: '1px solid #fecaca',
                              backgroundColor: '#fef2f2',
                              color: '#dc2626',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredExpenses.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.7rem 1.1rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              fontSize: '0.77rem',
              color: '#64748b'
            }}
          >
            <span>
              {filteredExpenses.length} {filteredExpenses.length === 1 ? 'expense' : 'expenses'}
            </span>
            <span>
              Total:{' '}
              <strong style={{ color: '#0f172a', fontSize: '0.86rem', fontVariantNumeric: 'tabular-nums' }}>
                ₹{stats.total.toLocaleString('en-IN')}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Add / Edit Expense Modal */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '520px',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.22)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '9px',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Wallet size={16} />
                </div>
                <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#0f172a' }}>
                  {editingExpense ? 'Edit Expense' : 'Add Expense'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  width: '28px',
                  height: '28px',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ padding: '1.2rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {formError && (
                <div
                  style={{
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    fontSize: '0.79rem',
                    fontWeight: 600
                  }}
                >
                  {formError}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Expense Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Kitchen Groceries, Electricity Bill, Plumber Repair"
                  style={{ ...controlStyle, width: '100%' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Category
                  </label>
                  <select
                    value={
                      isManualCategory || (form.category && !EXPENSE_CATEGORIES.includes(form.category))
                        ? '__manual__'
                        : form.category
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__manual__') {
                        setIsManualCategory(true);
                        setForm({
                          ...form,
                          category: EXPENSE_CATEGORIES.includes(form.category) ? '' : form.category
                        });
                      } else {
                        setIsManualCategory(false);
                        setForm({ ...form, category: val });
                      }
                    }}
                    style={{ ...controlStyle, width: '100%' }}
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__manual__">Other (Manual)</option>
                  </select>
                  {(isManualCategory || (form.category && !EXPENSE_CATEGORIES.includes(form.category))) && (
                    <input
                      type="text"
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      placeholder="Type category (e.g. Generator Fuel)"
                      style={{ ...controlStyle, width: '100%', marginTop: '0.45rem' }}
                    />
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Vendor (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.vendor}
                    onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                    placeholder="e.g. Reliance Fresh"
                    style={{ ...controlStyle, width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Amount (₹) *
                  </label>
                  <div style={{ position: 'relative' }}>
                    <IndianRupee
                      size={13}
                      style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      placeholder="0.00"
                      style={{
                        ...controlStyle,
                        width: '100%',
                        paddingLeft: '1.8rem',
                        fontWeight: 700
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Date *
                  </label>
                  <CustomDatePicker
                    value={form.date}
                    placeholder="DD/MM/YYYY"
                    onChange={(val) => setForm({ ...form, date: val })}
                    style={{ height: '38px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Payment Type *
                </label>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {PAYMENT_TYPES.map((pt) => {
                    const active = form.paymentType === pt.id;
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => setForm({ ...form, paymentType: pt.id })}
                        style={{
                          padding: '0.4rem 0.8rem',
                          borderRadius: '8px',
                          border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
                          backgroundColor: active ? '#eff6ff' : '#ffffff',
                          color: active ? '#1d4ed8' : '#475569',
                          fontSize: '0.79rem',
                          fontWeight: active ? 700 : 600,
                          cursor: 'pointer'
                        }}
                      >
                        {pt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  {selectedPaymentMeta.refLabel}
                </label>
                <input
                  type="text"
                  value={form.referenceNumber}
                  onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                  placeholder={selectedPaymentMeta.refPlaceholder}
                  style={{ ...controlStyle, width: '100%', fontFamily: 'monospace' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Any additional remarks..."
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '9px',
                    border: '1px solid #e2e8f0',
                    fontSize: '0.82rem',
                    resize: 'vertical',
                    outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={{
                    padding: '0.5rem 0.95rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    fontSize: '0.81rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '0.5rem 1.05rem',
                    borderRadius: '8px',
                    border: '1px solid #2563eb',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    fontSize: '0.81rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {editingExpense ? 'Save Changes' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          onClick={() => setPendingDelete(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '400px',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 40px -12px rgba(15, 23, 42, 0.22)',
              padding: '1.35rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.8rem' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Trash2 size={17} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#0f172a' }}>
                  Delete Expense?
                </h3>
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
                  Delete <strong style={{ color: '#0f172a' }}>{pendingDelete.title}</strong> (₹
                  {Number(pendingDelete.amount || 0).toLocaleString('en-IN')})?
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', marginTop: '1.2rem' }}>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                style={{
                  padding: '0.46rem 0.9rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteExpense?.(pendingDelete.id);
                  showToast?.(`🗑️ Deleted expense "${pendingDelete.title}".`);
                  setPendingDelete(null);
                }}
                style={{
                  padding: '0.46rem 0.95rem',
                  borderRadius: '8px',
                  border: '1px solid #dc2626',
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
