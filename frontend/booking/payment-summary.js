'use strict';

(function exposePaymentSummary(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingPaymentSummary = api;
}(typeof window === 'undefined' ? null : window, () => {
  function amount(value, field) {
    const text = value === null || value === undefined ? '0' : String(value);
    if (!/^(0|[1-9]\d*)$/.test(text)) {
      throw new TypeError(`${field} không hợp lệ.`);
    }
    return BigInt(text);
  }

  function buildPaymentSummary(order) {
    const total = amount(order?.total_amount, 'Tổng giá trị đơn');
    const payment = order?.payment || {};
    const collected = amount(payment.paid_amount, 'Số đã thanh toán');
    const refunded = amount(payment.refunded_amount, 'Số đã hoàn');
    const grossPaid = collected > total ? total : collected;
    const boundedRefund = refunded > grossPaid ? grossPaid : refunded;
    const paid = grossPaid - boundedRefund;
    const remaining = total - paid - boundedRefund;

    let status;
    let statusClass;
    if (boundedRefund > 0n) {
      status = 'Đã hoàn tiền';
      statusClass = 'bg-slate-100 text-slate-700';
    } else if (grossPaid === 0n) {
      status = 'Chờ thanh toán';
      statusClass = 'bg-slate-100 text-slate-700';
    } else if (remaining > 0n && payment.payment_option === 'DEPOSIT_50') {
      status = 'Đã đặt cọc 50%';
      statusClass = 'bg-amber-100 text-amber-800';
    } else if (remaining > 0n) {
      status = 'Chưa thanh toán đủ';
      statusClass = 'bg-amber-100 text-amber-800';
    } else {
      status = 'Đã thanh toán đủ';
      statusClass = 'bg-emerald-100 text-emerald-800';
    }

    let paymentMethod = 'Chưa xác định';
    if (payment.payment_option === 'FULL') paymentMethod = 'Thanh toán toàn bộ';
    if (payment.payment_option === 'DEPOSIT_50') paymentMethod = 'Đặt cọc 50%';

    return {
      totalAmount: total.toString(),
      paidAmount: paid.toString(),
      remainingAmount: remaining.toString(),
      refundedAmount: boundedRefund.toString(),
      status,
      statusClass,
      paymentMethod
    };
  }

  return { buildPaymentSummary };
}));
