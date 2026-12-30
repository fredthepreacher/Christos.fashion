// ============================================================
// Garment measurements, from Printify's own size guide for each blank
// (printify.com/app/products/<blueprint>, read 2026-12-30).
//
// A chart is keyed by Printify's blueprint id, which arrives with every product.
// It shows only when the product is really printed on that blank, so changing
// the blank in Printify hides the chart instead of leaving a wrong one up.
// Orders are not exchanged for size, so a wrong chart is worse than none.
// ============================================================
const SIZE_CHARTS = {
  1382: { // Bella+Canvas 3010
    short: 'Relaxed, boxy, dropped shoulders',
    fit: 'Relaxed, boxy fit with dropped shoulders. For a closer fit, compare with a tee you own before choosing.',
    tolerance: 1,
    sizes: { XS: [18.75, 26.25], S: [19.75, 27.25], M: [20.75, 27.75], L: [22.75, 28.75], XL: [24.75, 29.75], '2XL': [26.75, 30.25], '3XL': [28.75, 31.25] },
  },
  145: { // Gildan 64000
    short: 'Classic unisex, lightweight',
    fit: 'Classic unisex fit in a lightweight, soft cotton.',
    tolerance: 1.5,
    sizes: { XS: [16, 27], S: [18, 28], M: [20, 29], L: [22, 30], XL: [24, 31], '2XL': [26, 32], '3XL': [28, 33], '4XL': [30, 34], '5XL': [32, 35] },
  },
  6: { // Gildan 5000
    short: 'Classic unisex, medium weight',
    fit: 'Classic unisex fit in a sturdier, medium-weight cotton.',
    tolerance: 1.5,
    sizes: { S: [18, 28], M: [20, 29], L: [22, 30], XL: [24, 31], '2XL': [26, 32], '3XL': [28, 33], '4XL': [30, 34], '5XL': [32, 35] },
  },
};

// Rows for the sizes this product actually sells, or null when any of them is
// missing from the chart.
function sizeChartFor(product, sizes) {
  const chart = SIZE_CHARTS[product && product.blueprintId];
  if (!chart || !sizes.length || sizes.some(s => !chart.sizes[s])) return null;
  return { fit: chart.fit, tolerance: chart.tolerance, rows: sizes.map(s => ({ size: s, width: chart.sizes[s][0], length: chart.sizes[s][1] })) };
}

module.exports = { SIZE_CHARTS, sizeChartFor };
