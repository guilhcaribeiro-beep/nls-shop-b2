function isPlainValue(value) {
  return value !== null && typeof value !== 'boolean' && !Array.isArray(value) && (typeof value === 'string' || typeof value === 'number');
}

function optionalText(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) return null;
  return value.trim();
}

function requiredText(value, maxLength) {
  const text = optionalText(value, maxLength);
  return text && text.length ? text : null;
}

function positiveId(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function integer(value, min, max) {
  if (!isPlainValue(value)) return null;
  const parsed = typeof value === 'number' ? value : Number(value.trim());
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

function money(value, { min = 0, max = 1000000 } = {}) {
  if (!isPlainValue(value) || (typeof value === 'string' && !value.trim())) return null;
  const parsed = typeof value === 'number' ? value : Number(value.trim().replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return Number(parsed.toFixed(2));
}

function booleanValue(value) {
  return typeof value === 'boolean' ? value : null;
}

function validEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function strongPassword(value) {
  return typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value, 'utf8') <= 72 &&
    /[A-Z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9\s]/.test(value);
}

function safeImage(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) return null;
  const image = value.trim();
  if (/^img\/[\wÀ-ÿ .()_+%\-]+$/i.test(image)) return image;
  if (/^data:image\/(?:bmp|png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(image)) return image;
  if (/^https:\/\/[^\s]+$/i.test(image)) return image;
  return null;
}

module.exports = {
  optionalText,
  requiredText,
  positiveId,
  integer,
  money,
  booleanValue,
  validEmail,
  strongPassword,
  safeImage,
};
