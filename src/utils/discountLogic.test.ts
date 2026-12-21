import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCartDiscounts,
  canManageDiscounts,
  lookupDiscountCard,
} from './discountLogic.ts';
import {
  SEED_DISCOUNT_CARDS,
  SEED_DISCOUNT_OUTLETS,
  SEED_DISCOUNT_RULES,
} from '../data/discountSeedData.ts';
import { SEED_PRODUCTS } from '../data/seedData.ts';
import { calculateFiscalReceiptBreakdown } from './fop3Accounting.ts';
import { DEFAULT_FOP_ENTITY_CONFIG } from '../data/fop3SeedData.ts';

test('canManageDiscounts restricts configuration exclusively to owner and manager', () => {
  assert.equal(canManageDiscounts('owner'), true);
  assert.equal(canManageDiscounts('manager'), true);
  assert.equal(canManageDiscounts('cashier'), false);
  assert.equal(canManageDiscounts('warehouse_keeper'), false);
  assert.equal(canManageDiscounts('accountant'), false);
  assert.equal(canManageDiscounts(null), false);
});

test('lookupDiscountCard identifies guest by card number, barcode, or phone format', () => {
  const byCard = lookupDiscountCard(SEED_DISCOUNT_CARDS, 'пк1042');
  assert.equal(byCard.found, true);
  assert.equal(byCard.matchedBy, 'card');
  assert.equal(byCard.card?.cardNumber, 'ПК-1042');

  const byBarcode = lookupDiscountCard(SEED_DISCOUNT_CARDS, '2900001042001');
  assert.equal(byBarcode.found, true);
  assert.equal(byBarcode.matchedBy, 'barcode');
  assert.equal(byBarcode.card?.id, 'dcard-1');

  const byPhoneLocal = lookupDiscountCard(SEED_DISCOUNT_CARDS, '0677181463');
  assert.equal(byPhoneLocal.found, true);
  assert.equal(byPhoneLocal.matchedBy, 'phone');
  assert.equal(byPhoneLocal.card?.holderName, 'Артем Коваль');

  const byPhoneIntl = lookupDiscountCard(SEED_DISCOUNT_CARDS, '+380 (67) 718-14-63');
  assert.equal(byPhoneIntl.found, true);
  assert.equal(byPhoneIntl.matchedBy, 'phone');
  assert.equal(byPhoneIntl.card?.id, 'dcard-1');

  const missing = lookupDiscountCard(SEED_DISCOUNT_CARDS, 'ПК-9999');
  assert.equal(missing.found, false);
  assert.equal(missing.card, null);
});

test('calculateCartDiscounts applies percentage selectively by category, outlet, and conditions', () => {
  const draftBeer = SEED_PRODUCTS.find((p) => p.category === 'Пиво розливне')!;
  const chips = SEED_PRODUCTS.find((p) => p.category === 'Чипси')!;
  const card = SEED_DISCOUNT_CARDS[0];

  // Center has 10% on 'Пиво розливне' when minReceipt >= 250 UAH; 'Чипси' is NOT in Center discount rules.
  const evalEligible = calculateCartDiscounts({
    items: [
      { productId: draftBeer.id, name: draftBeer.name, unit: draftBeer.unit, price: 62, qty: 4 }, // 248 UAH
      { productId: chips.id, name: chips.name, unit: chips.unit, price: chips.price, qty: 1 }, // total >= 250
    ],
    products: SEED_PRODUCTS,
    outletName: 'Точка «Центр»',
    card,
    matchedBy: 'phone',
    outletConfigs: SEED_DISCOUNT_OUTLETS,
    rules: SEED_DISCOUNT_RULES,
  });

  const discountedBeer = evalEligible.discountedItems.find((i) => i.productId === draftBeer.id)!;
  const untouchedChips = evalEligible.discountedItems.find((i) => i.productId === chips.id)!;

  assert.equal(discountedBeer.originalPrice, 62);
  assert.equal(discountedBeer.discountPercent, 10);
  assert.equal(discountedBeer.price, 55.8);
  assert.equal(untouchedChips.discountPercent, undefined);
  assert.equal(untouchedChips.price, chips.price);
  assert.ok(evalEligible.discountTotalUah > 0);

  // Idempotency: re-running on already discounted items must NOT double-discount
  const secondPass = calculateCartDiscounts({
    items: evalEligible.discountedItems,
    products: SEED_PRODUCTS,
    outletName: 'Точка «Центр»',
    card,
    matchedBy: 'phone',
    outletConfigs: SEED_DISCOUNT_OUTLETS,
    rules: SEED_DISCOUNT_RULES,
  });
  assert.equal(secondPass.finalTotal, evalEligible.finalTotal);
  assert.equal(secondPass.discountTotalUah, evalEligible.discountTotalUah);

  // Fiscal excise breakdown uses discounted final prices
  const breakdown = calculateFiscalReceiptBreakdown(
    evalEligible.discountedItems,
    SEED_PRODUCTS,
    DEFAULT_FOP_ENTITY_CONFIG
  );
  assert.equal(breakdown.totalGross, evalEligible.finalTotal);
  assert.ok(breakdown.exciseTax5Amount > 0);
});

test('calculateCartDiscounts respects min receipt threshold, identification mode restriction, and disabled outlet', () => {
  const draftBeer = SEED_PRODUCTS.find((p) => p.category === 'Пиво розливне')!;
  const fish = SEED_PRODUCTS.find((p) => p.category === 'Риба')!;
  const card = SEED_DISCOUNT_CARDS[0];

  // Under 250 UAH for draft beer & identified by phone (note: Center fish rule allows only card/barcode)
  const restrictedEval = calculateCartDiscounts({
    items: [
      { productId: draftBeer.id, name: draftBeer.name, unit: draftBeer.unit, price: 62, qty: 1 }, // 62 UAH < 250
      { productId: fish.id, name: fish.name, unit: fish.unit, price: 90, qty: 1 }, // phone not allowed for fish rule
    ],
    products: SEED_PRODUCTS,
    outletName: 'Точка «Центр»',
    card,
    matchedBy: 'phone',
    outletConfigs: SEED_DISCOUNT_OUTLETS,
    rules: SEED_DISCOUNT_RULES,
  });
  assert.equal(restrictedEval.discountTotalUah, 0);
  assert.equal(restrictedEval.ineligibleReasons.length, 2);

  // Disabled outlet blocks all discounts
  const disabledOutlets = SEED_DISCOUNT_OUTLETS.map((o) =>
    o.outletName === 'Точка «Центр»' ? { ...o, enabled: false } : o
  );
  const disabledEval = calculateCartDiscounts({
    items: [{ productId: draftBeer.id, name: draftBeer.name, unit: draftBeer.unit, price: 62, qty: 5 }],
    products: SEED_PRODUCTS,
    outletName: 'Точка «Центр»',
    card,
    matchedBy: 'card',
    outletConfigs: disabledOutlets,
    rules: SEED_DISCOUNT_RULES,
  });
  assert.equal(disabledEval.discountTotalUah, 0);
  assert.equal(disabledEval.outletEnabled, false);
});
