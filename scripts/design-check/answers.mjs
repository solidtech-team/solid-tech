// Made-up API answers for the design check, with the cases that break layouts: an 80-letter
// name, a long note, big numbers, an archived row and every badge.
const long = "Baseus 65W GaN5 Pro fast charger with two USB-C ports and one USB-A port, white"
const at = "2026-12-20T07:14:00Z"
const page = (items) => ({ items, page: 0, size: 20, totalItems: 1234, totalPages: 62 })

const admin = { id: 1, fullName: "Chanthy Admin", username: "chanthy", role: "admin" }
const sessions = {
  admin: { ...admin, mustChangePassword: false },
  employee: { ...admin, id: 2, fullName: "Sok San", username: "sok", role: "employee" },
  "new-password": { ...admin, mustChangePassword: true },
}

const products = [
  [long, 1234, "1234.50", true, "2.00"],
  ["Smallwolf Mouse", 4, "29.00", false, null],
  ["Ugreen USB-C cable 1m", 0, "4.50", true, null],
  ["Old charger", 12, "9.00", false, null, false],
].map(([name, stock, price, pricesDiffer, fee, isActive = true], index) => ({
  id: index + 1,
  categoryId: 1,
  categoryName: index === 0 ? "Chargers and power banks for phones" : "Mice",
  name,
  slug: `product-${index + 1}`,
  warrantyDays: 180,
  flatDeliveryFee: fee,
  isActive,
  variantCount: 3,
  defaultPrice: price,
  pricesDiffer,
  totalStockOnHand: stock,
  thumbnailUrl: null,
}))

const movements = [
  [
    "warranty_replacement",
    -1,
    1233,
    "Two units were missing after the Sunday count. The empty boxes were still behind the counter, so they were probably sold without being entered.",
  ],
  ["count_correction", -1, 1234, "1 missing after Sunday count"],
  ["received", 1200, 1235, null],
  ["sale", -2, 35, null],
].map(([reason, quantityChange, stockAfter, note], index) => ({
  id: index + 1,
  quantityChange,
  stockAfter,
  reason,
  note,
  createdByName: index === 2 ? null : "Preah Sothearith Channarithvongsa Kim-Heng",
  createdAt: at,
}))

const stock = products.map((product, index) => ({
  variantId: index + 1,
  productId: product.id,
  productName: product.name,
  variantLabel: index === 0 ? "Ice Blue, Reaper edition" : "Black",
  thumbnailUrl: null,
  onHand: product.totalStockOnHand,
  reserved: index === 0 ? 1034 : 0,
  available: index === 0 ? 200 : product.totalStockOnHand,
  isActive: product.isActive,
  lastChange: movements[index],
}))

// Each stock row with a count correction, damaged unit or gift, the long notes included.
const manualChanges = stock.map((item, index) => ({
  variantId: item.variantId,
  productName: item.productName,
  variantLabel: item.variantLabel,
  thumbnailUrl: null,
  isActive: item.isActive,
  movement: { ...movements[index], reason: ["damaged", "gift", "count_correction"][index % 3] },
}))

const variants = (withCost) =>
  stock.map((item, index) => ({
    variantId: item.variantId,
    productId: item.productId,
    productName: item.productName,
    variantLabel: item.variantLabel,
    price: products[index].defaultPrice,
    availableStock: item.available,
    ...(withCost && { avgCost: "1017.26", isActive: item.isActive }),
  }))

const categories = [
  {
    id: 1,
    parentId: null,
    name: "Gaming accessories and streaming equipment for desks",
    activeProductCount: 1234,
  },
  { id: 2, parentId: 1, name: "Mouse pads", activeProductCount: 3 },
  { id: 3, parentId: null, name: "Fans", isActive: false },
  { id: 4, parentId: 3, name: "Desk fans with a very long name for small rooms", isActive: false },
].map((category) => ({
  slug: `c${category.id}`,
  isActive: true,
  activeProductCount: 0,
  ...category,
}))

const staff = [
  { ...sessions.admin, isActive: true },
  { ...sessions.employee, id: 2, isActive: true, mustChangePassword: true },
  {
    ...sessions.employee,
    id: 3,
    fullName: "Preah Sothearith Channarithvongsa Kim-Heng",
    username: "preah",
    isActive: false,
  },
].map((account) => ({ ...account, createdAt: at }))

// Six colours across two lengths: none, a few and many on hand, and a colour name long enough to wrap.
const colours = [
  ["White", 1234, "1234.50"],
  ["Black", 0, "1234.50"],
  ["Ice Blue", 3, "1199.00"],
  ["Midnight Green with a matte finish and a braided cable", 12, "1234.50"],
  ["Sunset Orange", 5, "999.99"],
  ["Gray", 48, "1234.50"],
]
const lengths = ["1m", "2m"]
const samplePhoto = (fill) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="${fill}"/></svg>`)}`
const productPhotos = [
  { id: 1, url: samplePhoto("#f4f4f5"), smallUrl: samplePhoto("#f4f4f5") },
  { id: 2, url: samplePhoto("#1f2937"), smallUrl: samplePhoto("#1f2937") },
  { id: 3, url: samplePhoto("#0f766e"), smallUrl: samplePhoto("#0f766e") },
]

const productDetail = {
  ...products[0],
  description: "Charges a laptop and a phone at once.",
  options: [
    {
      id: 1,
      name: "Colour",
      position: 0,
      values: colours.map(([value], i) => ({ id: i + 1, value, position: i })),
    },
    {
      id: 2,
      name: "Length",
      position: 1,
      values: lengths.map((value, i) => ({ id: 100 + i + 1, value, position: i })),
    },
  ],
  variants: colours.flatMap(([value, stockOnHand, price], i) =>
    lengths.map((length, j) => ({
      id: i * lengths.length + j + 1,
      price,
      stockOnHand: j === 0 ? stockOnHand : 0,
      isActive: true,
      optionValues: [
        { optionId: 1, optionName: "Colour", optionValueId: i + 1, value },
        { optionId: 2, optionName: "Length", optionValueId: 100 + j + 1, value: length },
      ],
      photoIds: i === 0 ? [1, 3] : i === 1 ? [2, 3] : i === 3 ? [3] : [],
    })),
  ),
  archivedVariants: [],
  photos: productPhotos,
  thumbnailPhotoId: 1,
}

const links = {
  items: [
    {
      id: 1,
      productId: 1,
      variantId: null,
      platform: "taobao",
      url: "https://item.taobao.com/item.htm?id=1234567890123",
      isCurrent: true,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
  ],
}

const cnyTopups = {
  balance: {
    cnyBalance: "820000.00",
    usdValue: "125000.00",
    averageRate: "6.560000",
  },
  items: [
    {
      id: 3,
      toppedUpOn: "2026-12-21",
      usdAmount: "125000.00",
      cnyAmount: "820000.00",
      rate: "6.560000",
      note: "Alipay transfer through ABA Bank for the December keyboard and charger restock run",
      editable: true,
      createdBy: 1,
      createdByName: "Preah Sothearith Channarithvongsa Kim-Heng",
      createdAt: at,
    },
    {
      id: 2,
      toppedUpOn: "2026-12-19",
      usdAmount: "500.00",
      cnyAmount: "3280.00",
      rate: "6.560000",
      note: "Top-up for supplier deposit",
      editable: false,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
    {
      id: 1,
      toppedUpOn: "2026-12-15",
      usdAmount: "300.00",
      cnyAmount: "2070.00",
      rate: "6.900000",
      note: null,
      editable: false,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
  ],
}

const chinaOrders = {
  balance: cnyTopups.balance,
  items: [
    {
      id: 2,
      platform: "pinduoduo",
      platformOrderNo: "261221-5207333769110829941",
      status: "ordered",
      orderedOn: "2026-12-21",
      cnyPerUsd: "6.857710",
      subtotalCny: "12450.00",
      chinaShippingCny: "25.00",
      totalCny: "12475.00",
      totalUsd: "1819.12",
      itemCount: 3,
      totalQuantity: 120,
      trackingCount: 2,
      items: [
        {
          productName: long,
          variantLabel: "Ice Blue, Reaper edition",
          quantity: 100,
        },
        {
          productName: "Smallwolf Mouse",
          variantLabel: "Black",
          quantity: 20,
        },
      ],
      trackingNumbers: [
        { carrier: "ZTO Express", trackingNo: "79166443178815" },
        { carrier: "YTO Express", trackingNo: "YT991200441122" },
      ],
      createdBy: 1,
      createdByName: "Preah Sothearith Channarithvongsa Kim-Heng",
      createdAt: at,
    },
    {
      id: 1,
      platform: "taobao",
      platformOrderNo: "TB-261215-001",
      status: "cancelled",
      orderedOn: "2026-12-15",
      cnyPerUsd: "6.560000",
      subtotalCny: "1000.00",
      chinaShippingCny: null,
      totalCny: "1000.00",
      totalUsd: "152.44",
      itemCount: 1,
      totalQuantity: 10,
      trackingCount: 0,
      items: [{ productName: "Ugreen USB-C cable 1m", variantLabel: "Black", quantity: 10 }],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
  ],
  page: 0,
  size: 20,
  totalItems: 2,
  totalPages: 1,
}

const chinaOrderDetail = {
  ...chinaOrders.items[0],
  note: "Store ships in two packages to LODA warehouse.",
  editable: true,
  cancellable: true,
  totalIncreaseLocked: false,
  items: [
    {
      id: 1,
      variantId: 1,
      productId: 1,
      productName: long,
      variantLabel: "Ice Blue, Reaper edition",
      productLinkId: 1,
      productLinkUrl: "https://item.taobao.com/item.htm?id=1234567890123",
      quantity: 100,
      unitPriceCny: "124.50",
      lineTotalCny: "12450.00",
    },
  ],
  trackingNumbers: [
    {
      id: 1,
      carrier: "ZTO Express",
      trackingNo: "79166443178815",
      createdAt: at,
    },
  ],
}

const chinaOrderPreview = {
  subtotalCny: "12450.00",
  chinaShippingCny: "25.00",
  totalCny: "12475.00",
  rate: "6.857710",
  totalUsd: "1819.12",
  currentCnyBalance: cnyTopups.balance.cnyBalance,
  remainingCnyBalance: cnyTopups.balance.cnyBalance,
  shortfallCny: null,
  hasEnoughBalance: true,
  totalIncreaseLocked: false,
}

const forwarders = [
  {
    id: 1,
    name: "LODA",
    feeBasis: "weight",
    isActive: true,
    note: "Small orders charged by kg, Guangzhou warehouse",
  },
  {
    id: 2,
    name: "CTT",
    feeBasis: "volume",
    isActive: true,
    note: "Big monitor arm and desk shipments charged by box volume",
  },
  {
    id: 3,
    name: "Phnom Penh Express Cargo Consolidation",
    feeBasis: "weight",
    isActive: false,
    note: null,
  },
]

const batches = {
  items: [
    {
      id: 1,
      batchCode: "B-261221-01",
      forwarderId: 1,
      forwarderName: "LODA",
      feeBasis: "weight",
      forwarderTracking: "LD-20261221-8899001122",
      status: "collecting",
      feeUsd: null,
      totalWeightKg: "12.450",
      sentOn: null,
      arrivedOn: null,
      parcelCount: 3,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
    {
      id: 2,
      batchCode: "B-261219-02",
      forwarderId: 2,
      forwarderName: "CTT",
      feeBasis: "volume",
      forwarderTracking: "CTT-998811",
      status: "sent",
      feeUsd: null,
      totalWeightKg: "48.000",
      sentOn: "2026-12-19",
      arrivedOn: null,
      parcelCount: 12,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
    {
      id: 3,
      batchCode: "B-261215-01",
      forwarderId: 1,
      forwarderName: "LODA",
      feeBasis: "weight",
      forwarderTracking: null,
      status: "receiving",
      feeUsd: null,
      totalWeightKg: "8.250",
      sentOn: "2026-12-15",
      arrivedOn: "2026-12-18",
      parcelCount: 4,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
    {
      id: 4,
      batchCode: "B-261210-01",
      forwarderId: 2,
      forwarderName: "CTT",
      feeBasis: "volume",
      forwarderTracking: "CTT-441100",
      status: "costed",
      feeUsd: "1245.50",
      totalWeightKg: "124.500",
      sentOn: "2026-12-10",
      arrivedOn: "2026-12-14",
      parcelCount: 1234,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: at,
    },
  ],
  page: 0,
  size: 20,
  totalItems: 4,
  totalPages: 1,
}

const batchDetail = {
  ...batches.items[0],
  costedBy: null,
  costedByName: null,
  costedAt: null,
  note: "December keyboard and charger restock batch at LODA warehouse.",
  editable: true,
  parcels: [
    {
      id: 1,
      batchId: 1,
      chinaOrderId: 2,
      platform: "pinduoduo",
      platformOrderNo: "261221-5207333769110829941",
      orderedOn: "2026-12-21",
      chinaOrderStatus: "ordered",
      itemCount: 2,
      totalQuantity: 120,
      totalCny: "12475.00",
      totalUsd: "1819.12",
      itemsSummary: [
        {
          productName: long,
          variantLabel: "Ice Blue, Reaper edition",
          quantity: 100,
        },
        {
          productName: "Smallwolf Mouse",
          variantLabel: "Black",
          quantity: 20,
        },
      ],
      trackingNumbers: [{ carrier: "ZTO Express", trackingNo: "79166443178815" }],
      weightKg: "4.250",
      feeShareUsd: null,
    },
  ],
}

const orderPayments = {
  orderId: 1,
  orderCode: "ST-261220-0042",
  orderStatus: "acknowledged",
  paymentStatus: "partially_paid",
  total: "12345678.90",
  paid: "2439033.34",
  leftToPay: "9906645.56",
  leftToPayKhr: "40617246800",
  exchangeRate: 4100,
  acceptsPayments: true,
  items: [
    {
      id: 1,
      method: "cash",
      currency: "KHR",
      amount: "9999999999",
      exchangeRate: 4100,
      amountUsd: "2439024.39",
      receivedByName: "Preah Sothearith Channarithvongsa Kim-Heng",
      paidAt: at,
    },
    {
      id: 2,
      method: "exchange_credit",
      currency: "USD",
      amount: "8.95",
      exchangeRate: 4100,
      amountUsd: "8.95",
      receivedByName: null,
      paidAt: at,
    },
  ],
}

const storeSettings = [
  ["exchange_rate", "4100", 1, "Preah Sothearith Channarithvongsa Kim-Heng"],
  ["reservation_minutes", "30", 1, "Chanthy Admin"],
  ["acknowledged_hold_until", "19:30", null, null],
  ["business_day_cutoff", "19:30", 1, "Chanthy Admin"],
  ["courier_return_days", "7", null, null],
  ["change_of_mind_days", "3", 1, "Chanthy Admin"],
  ["exchange_fee", "2.00", 1, "Chanthy Admin"],
  ["low_stock_threshold", "3", null, null],
].map(([key, value, updatedBy, updatedByName]) => ({
  key,
  value,
  updatedBy,
  updatedByName,
  updatedAt: at,
}))

/**
 * The answer to a request, as `{ status, body }` or `{ status, problem }`, or undefined when the
 * check has none yet. `as` is who is signed in.
 */
export function answer(path, as, method = "GET") {
  if (method === "POST" && /^\/api\/v1\/staff\/china-orders\/preview$/.test(path)) {
    return { status: 200, body: chinaOrderPreview }
  }
  if (method !== "GET") return undefined
  const routes = [
    [/^\/api\/v1\/public\/ping$/, () => ({ status: "ok" })],
    [
      /^\/api\/v1\/staff\/session$/,
      () => sessions[as] ?? { status: 401, problem: { status: 401, code: "UNAUTHENTICATED" } },
    ],
    [/^\/api\/v1\/staff\/products$/, () => page(products)],
    [/^\/api\/v1\/staff\/products\/\d+$/, () => productDetail],
    [/^\/api\/v1\/staff\/products\/\d+\/links$/, () => links],
    [/^\/api\/v1\/staff\/categories$/, () => categories],
    [/^\/api\/v1\/staff\/variants\/search$/, () => page(variants(false))],
    [/^\/api\/v1\/staff\/admin\/variants\/search$/, () => page(variants(true))],
    [/^\/api\/v1\/staff\/stock$/, () => page(stock)],
    [/^\/api\/v1\/staff\/stock\/\d+$/, () => stock[0]],
    [/^\/api\/v1\/staff\/stock\/\d+\/movements$/, () => page(movements)],
    [
      /^\/api\/v1\/staff\/admin\/stock\/manual-changes$/,
      () => ({ ...page(manualChanges), recentCount: 1234 }),
    ],
    [/^\/api\/v1\/staff\/accounts$/, () => staff],
    [/^\/api\/v1\/staff\/cny-topups$/, () => cnyTopups],
    [/^\/api\/v1\/staff\/china-orders$/, () => chinaOrders],
    [/^\/api\/v1\/staff\/china-orders\/\d+$/, () => chinaOrderDetail],
    [/^\/api\/v1\/staff\/forwarders$/, () => forwarders],
    [/^\/api\/v1\/staff\/batches$/, () => batches],
    [/^\/api\/v1\/staff\/batches\/\d+$/, () => batchDetail],
    [/^\/api\/v1\/staff\/orders\/\d+\/payments$/, () => orderPayments],
    [/^\/api\/v1\/staff\/settings$/, () => storeSettings],
  ]
  const body = routes.find(([pattern]) => pattern.test(path))?.[1]()
  return body?.problem ? body : body && { status: 200, body }
}
