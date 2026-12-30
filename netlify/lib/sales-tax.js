// ============================================================
// Christos.Fashion — sales tax at checkout, through Stripe Tax
//
// Off unless CHRISTOS_SALES_TAX=stripe. Stripe Tax works out the amount from
// the delivery address, so state and county rates never live in this code. It
// only charges tax in states the owner has added as registrations in Stripe:
// with no registration the answer is 0.
//
// Clothing uses Stripe's general clothing code, and delivery its shipping code,
// because some states tax the two differently.
// ============================================================
const CLOTHING_TAX_CODE = 'txcd_30011000';
const SHIPPING_TAX_CODE = 'txcd_92010001';

async function calculateSalesTax(stripe, { lines, shippingCents, shipping }) {
  const result = await stripe.tax.calculations.create({
    currency: 'usd',
    customer_details: {
      address_source: 'shipping',
      address: {
        line1: shipping.address1,
        ...(shipping.address2 ? { line2: shipping.address2 } : {}),
        city: shipping.city,
        state: String(shipping.state).trim().toUpperCase(),
        postal_code: String(shipping.zip).trim(),
        country: 'US',
      },
    },
    line_items: lines.map(l => ({ amount: l.amountCents, quantity: l.quantity, reference: l.reference, tax_behavior: 'exclusive', tax_code: CLOTHING_TAX_CODE })),
    ...(shippingCents > 0 ? { shipping_cost: { amount: shippingCents, tax_behavior: 'exclusive', tax_code: SHIPPING_TAX_CODE } } : {}),
  });
  const taxCents = result && result.tax_amount_exclusive;
  const goods = lines.reduce((n, l) => n + l.amountCents, 0) + shippingCents;
  // Refuse anything that does not add up instead of charging it.
  if (!Number.isInteger(taxCents) || taxCents < 0 || result.amount_total !== goods + taxCents) {
    throw new Error('Stripe Tax returned an amount that does not add up');
  }
  return { taxCents, calculationId: String(result.id || '') };
}

module.exports = { calculateSalesTax, CLOTHING_TAX_CODE, SHIPPING_TAX_CODE };
