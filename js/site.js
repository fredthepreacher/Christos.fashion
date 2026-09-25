// ============================================================
// CHRISTOS.FASHION — Site entry module (loaded on every page)
// Wires the cart drawer + engagement layer everywhere, so the bag,
// saved items and toasts behave the same on policy pages, guides,
// products and collections. Page-specific modules (home-loader,
// pdp) import the same singletons, so nothing initialises twice.
// ============================================================
import { CartUI } from './cart.js';
import './engage.js';

CartUI.init();
