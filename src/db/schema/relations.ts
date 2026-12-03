import { relations } from "drizzle-orm";

import { auditLog } from "./audit";
import { account, session, user } from "./auth";
import { cartItems, carts } from "./carts";
import { brands, categories, productImages, productSizes, products, stockMovements } from "./catalog";
import { costLines } from "./costs";
import { customers } from "./customers";
import { orderCancellations, orderEvents, orderExchanges, orderItems, orders } from "./orders";
import {
  preorderCampaignProducts,
  preorderCampaigns,
  preorderQuotas,
} from "./preorders";
import { promoCodeProducts, promoCodes, promoRedemptions } from "./promo";
import { reviewItems, reviews } from "./reviews";
import { ledgerEntries, offplatformSaleFees, offplatformSales } from "./sales";

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
}));
export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));
export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const brandRelations = relations(brands, ({ many }) => ({ products: many(products) }));
export const categoryRelations = relations(categories, ({ many }) => ({ products: many(products) }));

export const productRelations = relations(products, ({ one, many }) => ({
  brand: one(brands, { fields: [products.brandId], references: [brands.id] }),
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  images: many(productImages),
  sizes: many(productSizes),
  costLines: many(costLines),
}));
export const productImageRelations = relations(productImages, ({ one }) => ({
  product: one(products, { fields: [productImages.productId], references: [products.id] }),
}));
export const productSizeRelations = relations(productSizes, ({ one, many }) => ({
  product: one(products, { fields: [productSizes.productId], references: [products.id] }),
  movements: many(stockMovements),
  orderItems: many(orderItems),
}));
export const stockMovementRelations = relations(stockMovements, ({ one }) => ({
  size: one(productSizes, { fields: [stockMovements.productSizeId], references: [productSizes.id] }),
  actor: one(user, { fields: [stockMovements.actorId], references: [user.id] }),
}));
export const costLineRelations = relations(costLines, ({ one }) => ({
  product: one(products, { fields: [costLines.productId], references: [products.id] }),
  campaignProduct: one(preorderCampaignProducts, {
    fields: [costLines.campaignProductId],
    references: [preorderCampaignProducts.id],
  }),
}));

export const customerRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
}));

export const campaignRelations = relations(preorderCampaigns, ({ many }) => ({
  products: many(preorderCampaignProducts),
}));
export const campaignProductRelations = relations(preorderCampaignProducts, ({ one, many }) => ({
  campaign: one(preorderCampaigns, {
    fields: [preorderCampaignProducts.campaignId],
    references: [preorderCampaigns.id],
  }),
  product: one(products, { fields: [preorderCampaignProducts.productId], references: [products.id] }),
  quotas: many(preorderQuotas),
  costLines: many(costLines),
}));
export const quotaRelations = relations(preorderQuotas, ({ one }) => ({
  campaignProduct: one(preorderCampaignProducts, {
    fields: [preorderQuotas.campaignProductId],
    references: [preorderCampaignProducts.id],
  }),
}));

export const orderRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  items: many(orderItems),
  events: many(orderEvents),
  cancellation: one(orderCancellations),
  exchanges: many(orderExchanges),
  redemption: one(promoRedemptions),
  review: one(reviews),
  ledger: many(ledgerEntries),
}));
export const orderItemRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
  size: one(productSizes, { fields: [orderItems.productSizeId], references: [productSizes.id] }),
  quota: one(preorderQuotas, { fields: [orderItems.quotaId], references: [preorderQuotas.id] }),
}));
export const orderEventRelations = relations(orderEvents, ({ one }) => ({
  order: one(orders, { fields: [orderEvents.orderId], references: [orders.id] }),
  actor: one(user, { fields: [orderEvents.actorId], references: [user.id] }),
}));
export const orderCancellationRelations = relations(orderCancellations, ({ one }) => ({
  order: one(orders, { fields: [orderCancellations.orderId], references: [orders.id] }),
}));
export const orderExchangeRelations = relations(orderExchanges, ({ one }) => ({
  order: one(orders, { fields: [orderExchanges.orderId], references: [orders.id] }),
}));

export const promoCodeRelations = relations(promoCodes, ({ many }) => ({
  products: many(promoCodeProducts),
  redemptions: many(promoRedemptions),
}));
export const promoCodeProductRelations = relations(promoCodeProducts, ({ one }) => ({
  code: one(promoCodes, { fields: [promoCodeProducts.codeId], references: [promoCodes.id] }),
  product: one(products, { fields: [promoCodeProducts.productId], references: [products.id] }),
}));
export const promoRedemptionRelations = relations(promoRedemptions, ({ one }) => ({
  code: one(promoCodes, { fields: [promoRedemptions.codeId], references: [promoCodes.id] }),
  order: one(orders, { fields: [promoRedemptions.orderId], references: [orders.id] }),
  customer: one(customers, { fields: [promoRedemptions.customerId], references: [customers.id] }),
}));

export const cartRelations = relations(carts, ({ many }) => ({ items: many(cartItems) }));
export const cartItemRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }),
  size: one(productSizes, { fields: [cartItems.productSizeId], references: [productSizes.id] }),
  quota: one(preorderQuotas, { fields: [cartItems.quotaId], references: [preorderQuotas.id] }),
}));

export const offplatformSaleRelations = relations(offplatformSales, ({ one, many }) => ({
  product: one(products, { fields: [offplatformSales.productId], references: [products.id] }),
  customer: one(customers, { fields: [offplatformSales.customerId], references: [customers.id] }),
  fees: many(offplatformSaleFees),
}));
export const offplatformSaleFeeRelations = relations(offplatformSaleFees, ({ one }) => ({
  sale: one(offplatformSales, { fields: [offplatformSaleFees.saleId], references: [offplatformSales.id] }),
}));
export const ledgerRelations = relations(ledgerEntries, ({ one }) => ({
  order: one(orders, { fields: [ledgerEntries.orderId], references: [orders.id] }),
  offplatformSale: one(offplatformSales, {
    fields: [ledgerEntries.offplatformSaleId],
    references: [offplatformSales.id],
  }),
  actor: one(user, { fields: [ledgerEntries.actorId], references: [user.id] }),
}));

export const reviewRelations = relations(reviews, ({ one, many }) => ({
  order: one(orders, { fields: [reviews.orderId], references: [orders.id] }),
  items: many(reviewItems),
}));
export const reviewItemRelations = relations(reviewItems, ({ one }) => ({
  review: one(reviews, { fields: [reviewItems.reviewId], references: [reviews.id] }),
  orderItem: one(orderItems, { fields: [reviewItems.orderItemId], references: [orderItems.id] }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
  actor: one(user, { fields: [auditLog.actorId], references: [user.id] }),
}));
