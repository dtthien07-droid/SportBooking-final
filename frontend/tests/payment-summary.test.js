'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildPaymentSummary } = require('../booking/payment-summary.js');

const cases = [
  {
    name: 'chưa thanh toán',
    order: { total_amount: '200000', payment: { paid_amount: '0', refunded_amount: '0' } },
    expected: { paidAmount: '0', remainingAmount: '200000', refundedAmount: '0', status: 'Chờ thanh toán' }
  },
  {
    name: 'đặt cọc 50%',
    order: {
      total_amount: '200000',
      payment: {
        payment_option: 'DEPOSIT_50',
        paid_amount: '100000',
        refunded_amount: '0'
      }
    },
    expected: { paidAmount: '100000', remainingAmount: '100000', refundedAmount: '0', status: 'Đã đặt cọc 50%' }
  },
  {
    name: 'trả đủ',
    order: {
      total_amount: '200000',
      payment: { payment_option: 'FULL', paid_amount: '200000', refunded_amount: '0' }
    },
    expected: { paidAmount: '200000', remainingAmount: '0', refundedAmount: '0', status: 'Đã thanh toán đủ' }
  },
  {
    name: 'hoàn một phần',
    order: {
      total_amount: '200000',
      payment: { payment_option: 'FULL', paid_amount: '200000', refunded_amount: '50000' }
    },
    expected: { paidAmount: '150000', remainingAmount: '0', refundedAmount: '50000', status: 'Đã hoàn tiền' }
  },
  {
    name: 'hoàn toàn bộ',
    order: {
      total_amount: '200000',
      payment: { payment_option: 'FULL', paid_amount: '200000', refunded_amount: '200000' }
    },
    expected: { paidAmount: '0', remainingAmount: '0', refundedAmount: '200000', status: 'Đã hoàn tiền' }
  },
  {
    name: 'đơn đã hủy sau khi đặt cọc',
    order: {
      status: 'CANCELLED',
      total_amount: '200000',
      payment: {
        status: 'PAID',
        payment_option: 'DEPOSIT_50',
        paid_amount: '100000',
        refunded_amount: '0'
      }
    },
    expected: { paidAmount: '100000', remainingAmount: '100000', refundedAmount: '0', status: 'Đã đặt cọc 50%' }
  }
];

for (const { name, order, expected } of cases) {
  test(`payment summary: ${name}`, () => {
    const summary = buildPaymentSummary(order);
    for (const [field, value] of Object.entries(expected)) {
      assert.equal(summary[field], value);
    }
    const total = BigInt(summary.totalAmount);
    const paid = BigInt(summary.paidAmount);
    const remaining = BigInt(summary.remainingAmount);
    const refunded = BigInt(summary.refundedAmount);
    assert.ok(paid >= 0n && remaining >= 0n && refunded >= 0n);
    assert.ok(paid + remaining + refunded <= total);
  });
}

test('payment summary bounds inconsistent amounts to the booking total', () => {
  const summary = buildPaymentSummary({
    total_amount: '100',
    payment: { paid_amount: '150', refunded_amount: '200' }
  });
  assert.deepEqual(
    [summary.paidAmount, summary.remainingAmount, summary.refundedAmount],
    ['0', '0', '100']
  );
});
