const Coupons = {
  NLS10: {
    Label: 'R$ 10,00 de desconto',
    Value: 10,
  },
};

function findCoupon(code) {
  return Coupons[String(code || '').trim().toUpperCase()] || null;
}

function CouponDiscount(code, subtotal) {
  const coupon = findCoupon(code);
  if (!coupon) return 0;

  return Number(Math.min(coupon.Value, subtotal).toFixed(2));
}

function CouponInfo(code) {
  return findCoupon(code);
}

module.exports = { CouponDiscount, CouponInfo };
