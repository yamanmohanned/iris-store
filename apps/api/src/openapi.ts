/** مخططات الموارد المعادة، لتوثيق Swagger. */
const str = { type: 'string' } as const;
const int = { type: 'integer' } as const;
const bool = { type: 'boolean' } as const;
const arr = (items: object) => ({ type: 'array' as const, items });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

export const openApiSchemas = {
  Error: { type: 'object', required: ['ok', 'error'], properties: { ok: { type: 'boolean', enum: [false] }, error: str } },
  Category: {
    type: 'object',
    required: ['slug', 'name', 'title', 'description', 'image'],
    properties: { slug: str, name: str, title: str, description: str, image: str, unit: str, hidden: bool },
  },
  Product: {
    type: 'object',
    required: ['id', 'slug', 'sku', 'name', 'shortName', 'category', 'summary', 'metal', 'price', 'stock', 'image', 'gallery'],
    properties: {
      id: str,
      slug: str,
      sku: str,
      name: str,
      shortName: str,
      category: str,
      summary: str,
      metal: str,
      price: int,
      oldPrice: int,
      badge: str,
      stock: int,
      image: str,
      gallery: arr(str),
      videos: arr(str),
      swatches: arr(str),
      customColors: arr({ type: 'object', properties: { name: str, hex: str } }),
      sizes: arr({ type: 'object', properties: { label: str, note: str, soldOut: bool } }),
      tags: arr(str),
      source: str,
      sourceUrl: str,
      hidden: bool,
      content: { type: 'object' },
    },
  },
  Settings: {
    type: 'object',
    properties: {
      shippingFee: int,
      freeShippingThreshold: int,
      coupons: { type: 'object', additionalProperties: { type: 'object', properties: { percent: int, label: str } } },
      whatsapp: str,
      instagram: str,
      phone: str,
      email: str,
      address: str,
      deliveryZones: { type: 'object', additionalProperties: { type: 'object', properties: { fee: int, disabled: bool } } },
      heroImage: str,
      branding: { type: 'object' },
    },
  },
  Catalog: { type: 'object', properties: { categories: arr(ref('Category')), products: arr(ref('Product')), settings: ref('Settings') } },
  OrderLine: {
    type: 'object',
    properties: { productId: str, name: str, sku: str, image: str, qty: int, price: int, options: { type: 'object' } },
  },
  Order: {
    type: 'object',
    properties: {
      id: int,
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      status: { type: 'string', enum: ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned'] },
      customer: { type: 'object', properties: { name: str, phone: str, email: str } },
      delivery: {
        type: 'object',
        properties: { governorate: str, district: str, neighborhood: str, landmark: str, details: str, notes: str },
      },
      payment: { type: 'string', enum: ['cod'] },
      lines: arr(ref('OrderLine')),
      subtotal: int,
      discount: int,
      shipping: int,
      total: int,
      couponCode: str,
    },
  },
  AdminProfile: {
    type: 'object',
    properties: {
      id: str,
      username: str,
      name: str,
      title: str,
      role: { type: 'string', enum: ['owner', 'staff'] },
      permissions: {
        type: 'object',
        properties: Object.fromEntries(
          ['orders', 'products', 'categories', 'settings'].map((s) => [s, { type: 'string', enum: ['none', 'view', 'edit'] }]),
        ),
      },
    },
  },
};
