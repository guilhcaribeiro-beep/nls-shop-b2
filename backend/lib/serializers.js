// Settings

const DemoPhotos = {
  'admin@email.com': 'img/vendedor.jpg',
  'comprador@email.com': 'img/compradorr.jpg',
  'admin@nls.com': 'img/adm.png',
};

// Users

function UserPhoto(row) {
  if (row.photo && row.photo !== 'img/perfil.png') return row.photo;

  return DemoPhotos[row.email] || row.photo || 'img/perfil.png';
}

function PositivePercent(positive, negative) {
  const total = Number(positive || 0) + Number(negative || 0);
  if (!total) return null;

  return Math.round((Number(positive || 0) / total) * 100);
}

function PublicUser(row) {
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    displayName: row.display_name,
    email: row.email,
    phone: row.phone || '',
    birthDate: row.birth_date || '',
    role: row.role,
    balance: Number(row.balance) || 0,
    withdrawable: Number(row.withdrawable) || 0,
    photo: UserPhoto(row),
    verified: Boolean(row.verified),
    positiveReviews: Number(row.positive_reviews) || 0,
    negativeReviews: Number(row.negative_reviews) || 0,
    createdAt: row.created_at,
  };
}

// Products

function MapProduct(row, extra = {}) {
  return {
    id: row.id,
    sellerId: row.seller_id,
    sellerName: row.seller_name || row.display_name || null,
    sellerPhoto: row.seller_email !== undefined ? UserPhoto({ photo: row.seller_photo, email: row.seller_email }) : undefined,
    sellerVerified: row.seller_verified !== undefined ? Boolean(row.seller_verified) : undefined,
    title: row.title,
    synopsis: row.synopsis || '',
    description: row.description,
    price: Number(row.price),
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    category: row.category,
    game: row.game || '',
    image: row.image,
    status: row.status,
    rating: Number(row.rating) || 0,
    reviewsCount: row.reviews_count !== undefined ? Number(row.reviews_count) || 0 : undefined,
    views: Number(row.views) || 0,
    favoritesCount: Number(row.favorites_count) || 0,
    featured: Boolean(row.featured),
    discountPercent: Number(row.discount_percent) || 0,
    discountDays: Number(row.discount_days) || 0,
    discountUntil: row.discount_until || null,
    stock: Number(row.stock) || 0,
    deliveryType: row.delivery_type || 'manual',
    itemType: row.item_type || '',
    rarity: row.rarity || '',
    marketPrice: row.market_price != null ? Number(row.market_price) : null,
    salesCount: Number(row.sales_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...extra,
  };
}

function FormatMoney(value) {
  const number = Number(value);

  return Number.isFinite(number) ? Number(number.toFixed(2)) : 0;
}

module.exports = {
  PublicUser,
  MapProduct,
  FormatMoney,
  UserPhoto,
  PositivePercent,
};
