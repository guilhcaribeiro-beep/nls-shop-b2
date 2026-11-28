// Modules

const { SqliteDate } = require('../services/retention');

// Settings

const ItemSelect = `
  SELECT i.*, o.code AS order_code, o.buyer_id, o.created_at AS order_created_at, o.payment_method,
  p.image, p.delivery_type, s.display_name AS seller_name, b.display_name AS buyer_name,
  c.id AS conversation_id, r.id AS review_id, r.rating AS review_rating
  FROM order_items i
  JOIN orders o ON o.id = i.order_id
  JOIN users b ON b.id = o.buyer_id
  LEFT JOIN products p ON p.id = i.product_id
  LEFT JOIN users s ON s.id = i.seller_id
  LEFT JOIN conversations c ON c.order_id = i.order_id AND c.seller_id = i.seller_id
  LEFT JOIN reviews r ON r.order_item_id = i.id
`;

function SerializeItem(row, viewer) {
  const nowText = SqliteDate(new Date());
  const isBuyer = Boolean(viewer) && row.buyer_id === viewer.id;
  const isSeller = Boolean(viewer) && row.seller_id === viewer.id;
  const waiting = row.status === 'Aguardando entrega';
  const late = waiting && Boolean(row.deliver_by) && row.deliver_by <= nowText;

  return {
    id: row.id,
    orderId: row.order_id,
    orderCode: row.order_code,
    productId: row.product_id,
    title: row.title,
    image: row.image || 'img/icone.png',
    category: row.category,
    deliveryType: row.delivery_type || 'manual',
    unitPrice: Number(row.unit_price),
    quantity: row.quantity,
    total: Number((row.unit_price * row.quantity).toFixed(2)),
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    buyerId: row.buyer_id,
    buyerName: row.buyer_name,
    status: row.status,
    createdAt: row.order_created_at,
    deliverBy: row.deliver_by,
    deliveredAt: row.delivered_at,
    releaseAt: row.release_at,
    confirmedAt: row.confirmed_at,
    disputeReason: row.dispute_reason,
    disputeOpenedAt: row.dispute_opened_at,
    disputeResolution: row.dispute_resolution,
    conversationId: row.conversation_id,
    reviewed: Boolean(row.review_id),
    reviewRating: row.review_rating || null,
    late,
    role: isBuyer ? 'buyer' : isSeller ? 'seller' : 'admin',
    canDeliver: isSeller && waiting,
    canConfirm: isBuyer && row.status === 'Entregue',
    canDispute: isBuyer && (waiting || row.status === 'Entregue'),
    canCancel: isBuyer && late,
    canReview: isBuyer && row.status === 'Concluída' && !row.review_id,
  };
}

module.exports = { ItemSelect, SerializeItem };
