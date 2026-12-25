// ============================================================
// CHRISTOS.FASHION — Shared Variant Selector (v6)
//
// One implementation, two presentations:
//   • mountVariantSelector(container, product, onChange) — inline
//     (product pages).
//   • openVariantPicker(product, onAdd) — bottom-sheet modal
//     (quick add from any product grid).
//
// Guarantees (unchanged from v5):
//   • Only real, purchasable Printify options are shown
//     (the API already filters values to enabled variants).
//   • Color and Size are separate, clearly-labeled groups.
//   • Options that can't combine with the current selection are
//     disabled instead of failing at Add to Cart.
//   • Add to Cart stays disabled until every group is chosen, then maps
//     the exact combination to its Printify variant ID.
//   • Sold-out combinations stay visible but are marked, and the gallery can
//     follow the color before a size is chosen (third onChange argument).
// ============================================================

export function mountVariantSelector(container, product, onChange, initialVariantId) {
  var groups = (product.options || []).slice().sort(function (a, b) { return groupRank(a) - groupRank(b); });
  var selected = {};

  groups.forEach(function (g) { if (g.values.length === 1) selected[g.name] = g.values[0].id; });
  if (initialVariantId) {
    var init = product.variants.find(function (v) { return Number(v.id) === Number(initialVariantId); });
    if (init) groups.forEach(function (g) {
      var hit = g.values.find(function (val) { return init.options.indexOf(val.id) !== -1; });
      if (hit) selected[g.name] = hit.id;
    });
  }

  container.innerHTML = '';
  groups.forEach(function (g) {
    var wrap = document.createElement('fieldset');
    wrap.className = 'variant-group';
    var isColor = groupRank(g) === 0;
    wrap.innerHTML = '<legend class="variant-group-label">' + esc(singular(g.name)) +
      ' <span class="variant-group-choice"></span></legend><div class="variant-btns' + (isColor ? ' is-color' : '') + '"></div>';
    var btnsEl = wrap.querySelector('.variant-btns');
    g.values.forEach(function (val) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'variant-btn';
      btn.dataset.group = g.name;
      btn.dataset.valueId = val.id;
      btn.dataset.label = val.title;
      btn.setAttribute('aria-pressed', 'false');
      if (val.colors && val.colors.length) {
        btn.innerHTML = '<span class="variant-swatch" style="background:' + esc(val.colors[0]) + '"></span><span class="variant-btn-label">' + esc(val.title) + '</span>';
      } else {
        btn.textContent = val.title;
      }
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        if (selected[g.name] === val.id && g.values.length > 1) delete selected[g.name];
        else selected[g.name] = val.id;
        refresh();
      });
      btnsEl.appendChild(btn);
    });
    container.appendChild(wrap);
  });

  function matches(variant, ignoreGroup) {
    return Object.keys(selected).every(function (gName) {
      if (gName === ignoreGroup) return true;
      return variant.options.indexOf(selected[gName]) !== -1;
    });
  }
  function exact() {
    if (Object.keys(selected).length !== groups.length) return null;
    return product.variants.find(function (v) {
      return Object.keys(selected).every(function (gName) { return v.options.indexOf(selected[gName]) !== -1; });
    }) || null;
  }
  // The best variant to picture right now: the exact match, or any size of the
  // color chosen so far. Null until a color is known.
  function preview() {
    var hit = exact();
    if (hit) return hit;
    var color = groups.find(function (g) { return groupRank(g) === 0; });
    if (!color || !(color.name in selected)) return null;
    var same = product.variants.filter(function (v) { return v.options.indexOf(selected[color.name]) !== -1; });
    return same.find(function (v) { return v.image; }) || same[0] || null;
  }
  function missing() {
    return groups.filter(function (g) { return !(g.name in selected); }).map(function (g) { return singular(g.name).toLowerCase(); });
  }
  function refresh() {
    container.querySelectorAll('.variant-btn').forEach(function (btn) {
      var gName = btn.dataset.group, valId = parseInt(btn.dataset.valueId, 10);
      var possible = product.variants.some(function (v) { return v.options.indexOf(valId) !== -1 && matches(v, gName); });
      var on = selected[gName] === valId;
      btn.disabled = !possible;
      // Sold out = every variant this button could lead to is unavailable.
      var soldOut = possible && !product.variants.some(function (v) { return v.inStock !== false && v.options.indexOf(valId) !== -1 && matches(v, gName); });
      btn.classList.toggle('is-soldout', soldOut);
      if (soldOut) btn.setAttribute('aria-label', (btn.dataset.label || '') + ', sold out'); else btn.removeAttribute('aria-label');
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    groups.forEach(function (g, i) {
      var choiceEl = container.querySelectorAll('.variant-group-choice')[i];
      var val = g.values.find(function (v) { return v.id === selected[g.name]; });
      choiceEl.textContent = val ? val.title : '';
    });
    if (onChange) onChange(exact(), missing(), preview());
  }
  refresh();
  return { variant: exact, missing: missing, refresh: refresh };
}

var pickerEl = null;

var lastFocus = null;

export function openVariantPicker(product, onAdd) {
  lastFocus = document.activeElement;
  if (!pickerEl) buildDOM();
  var titleEl = pickerEl.querySelector('.variant-modal-title');
  var priceEl = pickerEl.querySelector('.variant-modal-price');
  var groupsEl = pickerEl.querySelector('.variant-groups');
  var addBtn = pickerEl.querySelector('.variant-add-btn');
  var hintEl = pickerEl.querySelector('.variant-hint');
  var imgEl = pickerEl.querySelector('.variant-modal-img');
  var linkEl = pickerEl.querySelector('.variant-modal-link');

  titleEl.textContent = String(product.title || '').split(' | ')[0].trim();
  if (linkEl) linkEl.href = product.productUrl || '/shop.html';
  groupsEl.scrollTop = 0;

  var prices = product.variants.map(function (v) { return v.price; });
  var lo = Math.min.apply(null, prices), hi = Math.max.apply(null, prices);

  var sel = mountVariantSelector(groupsEl, product, function (variant, miss, shown) {
    if (imgEl) {
      var src = (shown && shown.image) || product.image;
      if (src) { imgEl.src = src; imgEl.hidden = false; } else imgEl.hidden = true;
      imgEl.alt = shown && shown.image ? titleEl.textContent + ' in the selected color' : '';
    }
    if (variant) {
      priceEl.textContent = fmt(variant.price);
      if (variant.inStock === false) {
        addBtn.disabled = true; addBtn.textContent = 'Out of stock';
        hintEl.textContent = 'This combination is currently unavailable.';
      } else {
        addBtn.disabled = false; addBtn.textContent = 'Add to cart — ' + fmt(variant.price);
        hintEl.textContent = '';
      }
    } else {
      priceEl.textContent = lo === hi ? fmt(lo) : fmt(lo) + ' – ' + fmt(hi);
      addBtn.disabled = true; addBtn.textContent = 'Add to cart';
      hintEl.textContent = miss.length ? 'Choose a ' + miss.join(' and a ') : 'That combination isn’t available — try another.';
    }
  });

  addBtn.onclick = function () {
    var variant = sel.variant();
    if (!variant || variant.inStock === false) return;
    closeVariantPicker();
    onAdd(product, variant, addBtn);
  };

  pickerEl.classList.add('open');
  document.body.style.overflow = 'hidden';
  setTimeout(function () { var first = groupsEl.querySelector('.variant-btn:not(:disabled)'); if (first) first.focus({ preventScroll: true }); }, 60);
}

export function closeVariantPicker() {
  if (pickerEl) pickerEl.classList.remove('open');
  document.body.style.overflow = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}

function buildDOM() {
  var el = document.createElement('div');
  el.className = 'variant-modal-overlay';
  el.innerHTML =
    '<div class="variant-modal" role="dialog" aria-modal="true" aria-label="Choose options">' +
      '<div class="variant-modal-grab" aria-hidden="true"></div>' +
      '<div class="variant-modal-header">' +
        '<img class="variant-modal-img" alt="" width="72" height="72" hidden>' +
        '<div><h3 class="variant-modal-title"></h3><p class="variant-modal-price"></p>' +
        '<a class="variant-modal-link" href="#">View full details →</a></div>' +
        '<button type="button" class="variant-close" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="variant-groups"></div>' +
      '<div class="variant-modal-footer">' +
        '<p class="variant-hint" role="status"></p>' +
        '<button type="button" class="btn btn-primary variant-add-btn" disabled>Add to cart</button>' +
      '</div>' +
    '</div>';
  el.querySelector('.variant-close').addEventListener('click', closeVariantPicker);
  el.addEventListener('click', function (e) { if (e.target === el) closeVariantPicker(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && el.classList.contains('open')) closeVariantPicker(); });
  document.body.appendChild(el);
  pickerEl = el;
}

function groupRank(g) {
  var n = String((g.type || '') + ' ' + (g.name || '')).toLowerCase();
  if (n.indexOf('color') !== -1 || n.indexOf('colour') !== -1) return 0;
  if (n.indexOf('size') !== -1) return 1;
  return 2;
}
function singular(name) {
  var n = String(name || '').replace(/^(gildan|otto|clothing|hat)\s+/i, '').trim();
  if (/colors$/i.test(n)) return n.replace(/colors$/i, 'Color');
  if (/sizes$/i.test(n)) return n.replace(/sizes$/i, 'Size');
  return n.replace(/s$/i, '');
}
function fmt(cents) { return '$' + (cents / 100).toFixed(2); }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
